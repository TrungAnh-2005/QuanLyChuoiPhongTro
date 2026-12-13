package com.rental.auth.service.impl;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.rental.auth.dto.*;
import com.rental.auth.entity.LandlordProfile;
import com.rental.auth.entity.RefreshToken;
import com.rental.auth.entity.Role;
import com.rental.auth.entity.User;
import com.rental.auth.entity.UserStatus;
import com.rental.auth.exception.AppException;
import com.rental.auth.repository.LandlordProfileRepository;
import com.rental.auth.repository.RefreshTokenRepository;
import com.rental.auth.repository.RoleRepository;
import com.rental.auth.repository.UserRepository;
import com.rental.auth.security.JwtTokenProvider;
import com.rental.auth.service.AuthService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.HttpStatusCodeException;
import org.springframework.web.client.RestTemplate;

import java.time.Instant;
import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class AuthServiceImpl implements AuthService {

    private final UserRepository userRepository;
    private final RoleRepository roleRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final LandlordProfileRepository landlordProfileRepository;
    private final PasswordEncoder passwordEncoder;
    private final AuthenticationManager authenticationManager;
    private final JwtTokenProvider jwtTokenProvider;
    private final ObjectMapper objectMapper;
    private final RestTemplate restTemplate = new RestTemplate();

    @Value("${services.tenant.url:http://127.0.0.1:8083}")
    private String tenantServiceUrl;

    @Value("${services.notification.url:http://127.0.0.1:8089}")
    private String notificationServiceUrl;

    @Override
    @Transactional
    public AuthResponse login(LoginRequest request) {
        String loginId = request.getUsernameOrEmail() != null ? request.getUsernameOrEmail().trim() : "";
        User user = userRepository.findByUsernameOrEmail(loginId, loginId)
                .orElseThrow(() -> new AppException("Sai tên đăng nhập hoặc mật khẩu.", HttpStatus.UNAUTHORIZED, "INVALID_CREDENTIALS"));

        if (user.getStatus() != UserStatus.ACTIVE) {
            if (!passwordEncoder.matches(request.getPassword(), user.getPassword())) {
                throw new AppException("Sai tên đăng nhập hoặc mật khẩu.", HttpStatus.UNAUTHORIZED, "INVALID_CREDENTIALS");
            }
            if (user.getStatus() == UserStatus.PENDING_KYC) {
                throw new AppException(
                        "Tài khoản Chủ trọ của bạn đang chờ Quản trị viên thẩm định KYC CCCD. Vui lòng đợi Admin duyệt rồi đăng nhập lại.",
                        HttpStatus.FORBIDDEN,
                        "PENDING_KYC"
                );
            }
            if (user.getStatus() == UserStatus.LOCKED) {
                String reason = landlordProfileRepository.findByUserId(user.getId())
                        .filter(p -> "REJECTED".equalsIgnoreCase(p.getKycStatus()) && p.getRejectionReason() != null && !p.getRejectionReason().isBlank())
                        .map(p -> "Hồ sơ KYC đã bị từ chối: " + p.getRejectionReason())
                        .orElse("Tài khoản đã bị khóa. Vui lòng liên hệ Quản trị viên.");
                throw new AppException(reason, HttpStatus.FORBIDDEN, "ACCOUNT_INACTIVE");
            }
            throw new AppException("Tài khoản chưa hoạt động (" + user.getStatus().name() + ").", HttpStatus.FORBIDDEN, "ACCOUNT_INACTIVE");
        }

        authenticationManager.authenticate(
                new UsernamePasswordAuthenticationToken(user.getUsername(), request.getPassword())
        );

        String accessToken = jwtTokenProvider.generateToken(user);
        String refreshTokenString = jwtTokenProvider.generateRefreshTokenString();

        RefreshToken refreshToken = RefreshToken.builder()
                .token(refreshTokenString)
                .user(user)
                .expiryDate(Instant.now().plusMillis(jwtTokenProvider.getRefreshExpiration()))
                .revoked(false)
                .build();

        refreshTokenRepository.save(refreshToken);

        return AuthResponse.builder()
                .accessToken(accessToken)
                .refreshToken(refreshTokenString)
                .tokenType("Bearer")
                .expiresIn(jwtTokenProvider.getJwtExpiration() / 1000)
                .user(mapToUserResponse(user))
                .build();
    }

    @Override
    @Transactional
    public UserResponse register(RegisterRequest request) {
        return registerInternal(request, false);
    }

    @Override
    @Transactional
    public UserResponse createStaffAccountByAdmin(RegisterRequest request) {
        return registerInternal(request, true);
    }

    private UserResponse registerInternal(RegisterRequest request, boolean adminCreated) {
        String username = request.getUsername() != null ? request.getUsername().trim() : "";
        String email = request.getEmail() != null ? request.getEmail().trim().toLowerCase() : "";
        String phone = request.getPhone() != null ? request.getPhone().trim() : "";
        String cccd = request.getIdentityCard() != null ? request.getIdentityCard().trim() : "";
        String hometown = firstNonBlank(request.getHometown(), request.getPermanentAddress());

        if (userRepository.existsByUsername(username)) {
            throw new AppException("Tên đăng nhập đã tồn tại, vui lòng chọn tên khác.", HttpStatus.BAD_REQUEST, "USERNAME_EXISTS");
        }

        if (userRepository.existsByEmail(email)) {
            throw new AppException("Email này đã được đăng ký, vui lòng nhập email khác.", HttpStatus.BAD_REQUEST, "EMAIL_EXISTS");
        }

        if (!phone.isBlank() && userRepository.existsByPhone(phone)) {
            throw new AppException("Số điện thoại này đã được đăng ký, vui lòng nhập số khác.", HttpStatus.BAD_REQUEST, "PHONE_EXISTS");
        }

        String targetRoleName = "ROLE_TENANT";
        if (request.getRole() != null && !request.getRole().isBlank()) {
            String roleUpper = request.getRole().trim().toUpperCase();
            targetRoleName = roleUpper.startsWith("ROLE_") ? roleUpper : "ROLE_" + roleUpper;
        }

        if (!Set.of("ROLE_TENANT", "ROLE_STAFF").contains(targetRoleName)) {
            throw new AppException("Vai trò đăng ký không hợp lệ.", HttpStatus.BAD_REQUEST, "INVALID_ROLE");
        }

        if ("ROLE_STAFF".equals(targetRoleName) && !adminCreated) {
            if (!cccd.matches("\\d{12}")) {
                throw new AppException("Số CCCD gắn chip của Chủ trọ phải gồm đúng 12 chữ số.", HttpStatus.BAD_REQUEST, "INVALID_IDENTITY_CARD");
            }
            if (landlordProfileRepository.findByIdentityCard(cccd).isPresent()) {
                throw new AppException("Số CCCD này đã được đăng ký hồ sơ Chủ trọ trước đó.", HttpStatus.BAD_REQUEST, "IDENTITY_CARD_EXISTS");
            }
            if (isBlank(request.getCccdFrontUrl()) || isBlank(request.getCccdBackUrl())) {
                throw new AppException("Vui lòng chụp hoặc tải lên đủ ảnh CCCD 2 mặt (Mặt trước & Mặt sau) để Admin duyệt KYC.", HttpStatus.BAD_REQUEST, "CCCD_IMAGES_REQUIRED");
            }
            if (isBlank(hometown)) {
                throw new AppException("Vui lòng nhập Địa chỉ thường trú / Quê quán của Chủ trọ.", HttpStatus.BAD_REQUEST, "ADDRESS_REQUIRED");
            }
        }

        if ("ROLE_TENANT".equals(targetRoleName)) {
            if (!cccd.matches("\\d{12}")) {
                throw new AppException("Số CCCD gắn chip của Khách thuê phải gồm đúng 12 chữ số.", HttpStatus.BAD_REQUEST, "INVALID_IDENTITY_CARD");
            }
            if (isBlank(hometown)) {
                throw new AppException("Vui lòng nhập Quê quán / Địa chỉ thường trú của Khách thuê.", HttpStatus.BAD_REQUEST, "HOMETOWN_REQUIRED");
            }
            if (isBlank(request.getCccdFrontUrl()) || isBlank(request.getCccdBackUrl())) {
                throw new AppException("Vui lòng chụp hoặc tải lên đủ ảnh CCCD 2 mặt (Mặt trước & Mặt sau).", HttpStatus.BAD_REQUEST, "CCCD_IMAGES_REQUIRED");
            }
        }

        final String roleNameToFind = targetRoleName;
        Role role = roleRepository.findByName(roleNameToFind)
                .orElseGet(() -> roleRepository.save(Role.builder().name(roleNameToFind).build()));

        Set<Role> roles = new HashSet<>();
        roles.add(role);

        String pkg = !isBlank(request.getPackageCode())
                ? request.getPackageCode().trim().toUpperCase()
                : ("ROLE_STAFF".equals(targetRoleName) ? "TRIAL" : "FREE");
        int maxHouses = switch (pkg) {
            case "BASIC" -> 2;
            case "PRO", "ENTERPRISE" -> 999;
            default -> 1;
        };

        UserStatus initialStatus = ("ROLE_STAFF".equals(targetRoleName) && !adminCreated)
                ? UserStatus.PENDING_KYC
                : UserStatus.ACTIVE;

        User user = User.builder()
                .username(username)
                .email(email)
                .password(passwordEncoder.encode(request.getPassword()))
                .fullName(request.getFullName().trim())
                .phone(phone.isBlank() ? null : phone)
                .role(targetRoleName)
                .packageCode(pkg)
                .maxHousesLimit(maxHouses)
                .status(initialStatus)
                .roles(roles)
                .build();

        User savedUser = userRepository.save(user);

        if ("ROLE_STAFF".equals(targetRoleName)) {
            if (!adminCreated || !cccd.isBlank()) {
                LandlordProfile profile = LandlordProfile.builder()
                        .userId(savedUser.getId())
                        .identityCard(cccd.isBlank() ? String.format("00109%07d", savedUser.getId()) : cccd)
                        .fullName(savedUser.getFullName())
                        .permanentAddress(hometown.isBlank() ? "Chưa cập nhật" : hometown)
                        .cccdFrontUrl(isBlank(request.getCccdFrontUrl()) ? "ADMIN_CREATED" : request.getCccdFrontUrl().trim())
                        .cccdBackUrl(isBlank(request.getCccdBackUrl()) ? "ADMIN_CREATED" : request.getCccdBackUrl().trim())
                        .taxCode(request.getTaxCode() != null ? request.getTaxCode().trim() : null)
                        .kycStatus(adminCreated ? "VERIFIED" : "PENDING")
                        .verifiedAt(adminCreated ? LocalDateTime.now() : null)
                        .build();
                landlordProfileRepository.save(profile);
            }
            if (!adminCreated) {
                notifyAdminsPendingKyc(savedUser, cccd);
            }
        } else if ("ROLE_TENANT".equals(targetRoleName)) {
            syncTenantProfile(savedUser, cccd, hometown, request.getCccdFrontUrl().trim(), request.getCccdBackUrl().trim());
        }

        return mapToUserResponse(savedUser);
    }

    private void notifyAdminsPendingKyc(User staffUser, String cccd) {
        try {
            List<User> admins = userRepository.findByRoles_Name("ROLE_ADMIN");
            HttpHeaders headers = new HttpHeaders();
            headers.setContentType(MediaType.APPLICATION_JSON);
            headers.set("X-User-Roles", "ROLE_ADMIN");

            String title = "Hồ sơ KYC Chủ trọ mới chờ duyệt";
            String content = String.format(
                    "Chủ trọ %s (@%s, CCCD %s) vừa đăng ký và gửi ảnh CCCD 2 mặt. Vui lòng vào mục Quản Trị Chủ Trọ → Tab Thẩm Định KYC để duyệt trước khi cho phép đăng nhập.",
                    staffUser.getFullName(), staffUser.getUsername(), cccd
            );

            for (User admin : admins) {
                Map<String, Object> body = Map.of(
                        "userId", admin.getId(),
                        "title", title,
                        "content", content,
                        "type", "KYC_PENDING"
                );
                restTemplate.postForEntity(
                        notificationServiceUrl + "/api/notifications",
                        new HttpEntity<>(body, headers),
                        String.class
                );
            }
        } catch (Exception ex) {
            log.warn("Could not dispatch pending KYC notification to admins: {}", ex.getMessage());
        }
    }

    private void syncTenantProfile(User tenantUser, String cccd, String hometown, String frontUrl, String backUrl) {
        try {
            HttpHeaders headers = new HttpHeaders();
            headers.setContentType(MediaType.APPLICATION_JSON);
            headers.set("X-User-Id", String.valueOf(tenantUser.getId()));
            headers.set("X-User-Roles", "ROLE_TENANT");

            Map<String, Object> body = new LinkedHashMap<>();
            body.put("userId", tenantUser.getId());
            body.put("fullName", tenantUser.getFullName());
            body.put("identityCard", cccd);
            body.put("phone", tenantUser.getPhone());
            body.put("email", tenantUser.getEmail());
            body.put("hometown", hometown);
            body.put("address", hometown);
            body.put("documents", List.of(
                    Map.of("docType", "CCCD_FRONT", "fileUrl", frontUrl),
                    Map.of("docType", "CCCD_BACK", "fileUrl", backUrl)
            ));

            restTemplate.postForEntity(
                    tenantServiceUrl + "/api/tenants",
                    new HttpEntity<>(body, headers),
                    String.class
            );
        } catch (HttpStatusCodeException ex) {
            String extracted = extractErrorMessage(ex.getResponseBodyAsString());
            throw new AppException(
                    !extracted.isBlank() ? extracted : "Không thể khởi tạo hồ sơ khách thuê (CCCD hoặc SĐT có thể đã tồn tại).",
                    HttpStatus.BAD_REQUEST,
                    "TENANT_PROFILE_CREATE_FAILED"
            );
        } catch (Exception ex) {
            log.error("Failed to sync tenant profile for user {}: {}", tenantUser.getUsername(), ex.getMessage());
            throw new AppException(
                    "Không kết nối được dịch vụ hồ sơ khách thuê. Vui lòng thử lại sau.",
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "TENANT_SERVICE_UNAVAILABLE"
            );
        }
    }

    private String extractErrorMessage(String jsonBody) {
        if (jsonBody == null || jsonBody.isBlank()) return "";
        try {
            JsonNode node = objectMapper.readTree(jsonBody);
            if (node.hasNonNull("message")) return node.get("message").asText();
        } catch (Exception ignored) {
        }
        return "";
    }

    private static boolean isBlank(String val) {
        return val == null || val.trim().isEmpty();
    }

    private static String firstNonBlank(String a, String b) {
        if (!isBlank(a)) return a.trim();
        if (!isBlank(b)) return b.trim();
        return "";
    }

    @Override
    @Transactional
    public AuthResponse refreshToken(RefreshTokenRequest request) {
        RefreshToken refreshToken = refreshTokenRepository.findByTokenAndRevokedFalse(request.getRefreshToken())
                .orElseThrow(() -> new AppException("Invalid or revoked refresh token", HttpStatus.UNAUTHORIZED, "INVALID_REFRESH_TOKEN"));

        if (refreshToken.getExpiryDate().isBefore(Instant.now())) {
            refreshToken.setRevoked(true);
            refreshTokenRepository.save(refreshToken);
            throw new AppException("Refresh token has expired", HttpStatus.UNAUTHORIZED, "EXPIRED_REFRESH_TOKEN");
        }

        User user = refreshToken.getUser();
        if (user.getStatus() != UserStatus.ACTIVE) {
            throw new AppException("User account is inactive", HttpStatus.FORBIDDEN, "ACCOUNT_INACTIVE");
        }

        String newAccessToken = jwtTokenProvider.generateToken(user);

        return AuthResponse.builder()
                .accessToken(newAccessToken)
                .refreshToken(refreshToken.getToken())
                .tokenType("Bearer")
                .expiresIn(jwtTokenProvider.getJwtExpiration() / 1000)
                .user(mapToUserResponse(user))
                .build();
    }

    @Override
    @Transactional(readOnly = true)
    public UserResponse getCurrentUser(String username) {
        User user = userRepository.findByUsername(username)
                .orElseThrow(() -> new AppException("User not found", HttpStatus.NOT_FOUND, "USER_NOT_FOUND"));

        return mapToUserResponse(user);
    }

    private UserResponse mapToUserResponse(User user) {
        Set<String> roleNames = user.getRoles().stream()
                .map(Role::getName)
                .collect(Collectors.toSet());

        return UserResponse.builder()
                .id(user.getId())
                .username(user.getUsername())
                .email(user.getEmail())
                .fullName(user.getFullName())
                .phone(user.getPhone())
                .status(user.getStatus().name())
                .roles(roleNames)
                .createdAt(user.getCreatedAt())
                .build();
    }
}
