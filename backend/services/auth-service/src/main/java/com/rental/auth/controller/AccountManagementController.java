package com.rental.auth.controller;
import com.rental.auth.entity.*;
import com.rental.auth.repository.*;
import com.rental.auth.dto.RegisterRequest;
import com.rental.auth.service.AuthService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import java.time.LocalDateTime;
import java.util.*;
@RestController @RequestMapping("/api/auth") @RequiredArgsConstructor
public class AccountManagementController {
    private final UserRepository users;
    private final LandlordProfileRepository profiles;
    private final PasswordEncoder passwords;
    private final AuthService auth;
    private Map<String,Object> ok(Object data) { return Map.of("success",true,"data",data); }
    private String packageLabel(String code) {
        if (code == null) return "Dùng Thử 14 Ngày (TRIAL)";
        return switch (code.toUpperCase()) {
            case "BASIC" -> "Gói Cơ Bản (BASIC)";
            case "PRO" -> "Gói Chuyên Nghiệp (PRO)";
            case "ENTERPRISE" -> "Gói Doanh Nghiệp (ENTERPRISE)";
            default -> "Dùng Thử 14 Ngày (TRIAL)";
        };
    }
    private Map<String,Object> view(User u) {
        Map<String,Object> data = new LinkedHashMap<>();
        String kycStatus = profiles.findByUserId(u.getId()).map(LandlordProfile::getKycStatus).orElse(null);
        String pkg = u.getPackageCode() != null ? u.getPackageCode() : "TRIAL";
        Integer maxHouses = u.getMaxHousesLimit() != null ? u.getMaxHousesLimit() : ("BASIC".equalsIgnoreCase(pkg) ? 2 : ("PRO".equalsIgnoreCase(pkg) || "ENTERPRISE".equalsIgnoreCase(pkg)) ? 999 : 1);
        data.put("id",u.getId()); data.put("username",u.getUsername()); data.put("email",u.getEmail()); data.put("fullName",u.getFullName()); data.put("phone",u.getPhone()); data.put("status",u.getStatus()); data.put("packageCode",pkg); data.put("subscriptionPackage",packageLabel(pkg)); data.put("maxHousesLimit",maxHouses); data.put("kycStatus",kycStatus);
        return data;
    }
    @GetMapping("/accounts/me") public Object own(Authentication authentication) { return ok(List.of(view(users.findByUsername(authentication.getName()).orElseThrow()))); }
    @GetMapping("/accounts") @PreAuthorize("hasRole('ADMIN')")
    public Map<String,Object> list() { return ok(users.findAll().stream().filter(u -> u.getRoles().stream().anyMatch(r -> r.getName().equals("ROLE_STAFF"))).map(this::view).toList()); }
    @PostMapping("/accounts") @PreAuthorize("hasRole('ADMIN')")
    public Object create(@Valid @RequestBody RegisterRequest request) { request.setRole("STAFF"); return ok(auth.createStaffAccountByAdmin(request)); }
    @PatchMapping("/accounts/{id}") @PreAuthorize("hasRole('ADMIN')") @Transactional
    public Object update(@PathVariable Long id, @RequestBody Map<String,String> body) {
        User u = users.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        if (body.containsKey("status")) u.setStatus(UserStatus.valueOf(body.get("status")));
        if (body.containsKey("packageCode")) {
            String pkg = body.get("packageCode").toUpperCase();
            u.setPackageCode(pkg);
            u.setMaxHousesLimit("BASIC".equals(pkg) ? 2 : ("PRO".equals(pkg) || "ENTERPRISE".equals(pkg)) ? 999 : 1);
        }
        return ok(view(users.save(u)));
    }
    private Object reset(User u, String password) {
        if (password == null || password.length() < 8) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Mật khẩu mới cần ít nhất 8 ký tự");
        u.setPassword(passwords.encode(password)); users.save(u); return ok(Map.of("id",u.getId()));
    }
    @PostMapping("/accounts/{id}/reset-password") @PreAuthorize("hasRole('ADMIN')")
    public Object reset(@PathVariable Long id,@RequestBody Map<String,String> body) { return reset(users.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND)),body.get("password")); }
    @PostMapping("/accounts/reset-by-email") @PreAuthorize("hasRole('ADMIN')")
    public Object resetByEmail(@RequestBody Map<String,String> body) { return reset(users.findByEmail(body.get("email")).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND)),body.get("password")); }
    private Map<String, Object> profileView(LandlordProfile p) {
        Map<String, Object> m = new LinkedHashMap<>();
        User u = users.findById(p.getUserId()).orElse(null);
        m.put("id", p.getId());
        m.put("userId", p.getUserId());
        m.put("landlordId", p.getUserId());
        m.put("username", u != null ? u.getUsername() : null);
        m.put("landlordName", u != null ? u.getFullName() : p.getFullName());
        m.put("fullName", p.getFullName() != null ? p.getFullName() : (u != null ? u.getFullName() : null));
        m.put("phone", u != null ? u.getPhone() : null);
        m.put("landlordPhone", u != null ? u.getPhone() : null);
        m.put("email", u != null ? u.getEmail() : null);
        m.put("identityCard", p.getIdentityCard());
        m.put("birthDate", p.getBirthDate());
        m.put("issueDate", p.getIssueDate());
        m.put("issuePlace", p.getIssuePlace());
        m.put("permanentAddress", p.getPermanentAddress());
        m.put("cccdFrontUrl", p.getCccdFrontUrl());
        m.put("cccdBackUrl", p.getCccdBackUrl());
        m.put("taxCode", p.getTaxCode());
        m.put("businessLicenseUrl", p.getBusinessLicenseUrl());
        m.put("kycStatus", p.getKycStatus());
        m.put("rejectionReason", p.getRejectionReason());
        m.put("verifiedAt", p.getVerifiedAt());
        m.put("createdAt", p.getCreatedAt());
        return m;
    }
    @GetMapping("/profiles") @PreAuthorize("hasAnyRole('ADMIN','STAFF')")
    public Object profiles(Authentication authentication) {
        if (authentication.getAuthorities().stream().anyMatch(a -> a.getAuthority().equals("ROLE_ADMIN"))) {
            return ok(profiles.findAll().stream().map(this::profileView).toList());
        }
        User u = users.findByUsername(authentication.getName()).orElseThrow();
        return ok(profiles.findByUserId(u.getId()).stream().map(this::profileView).toList());
    }
    @PatchMapping("/profiles/{id}") @PreAuthorize("hasRole('ADMIN')") @Transactional
    public Object verify(@PathVariable Long id, @RequestBody Map<String, String> body) {
        String status = body.get("kycStatus");
        if (!"VERIFIED".equals(status) && !"REJECTED".equals(status)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Trạng thái duyệt KYC không hợp lệ");
        }
        String reason = Objects.toString(body.get("rejectionReason"), "").trim();
        if ("REJECTED".equals(status) && (reason.isEmpty() || reason.length() > 255)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Lý do từ chối cần từ 1 đến 255 ký tự");
        }
        LandlordProfile profile = profiles.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        profile.setKycStatus(status);
        profile.setRejectionReason("REJECTED".equals(status) ? reason : null);
        profile.setVerifiedAt("VERIFIED".equals(status) ? LocalDateTime.now() : null);
        LandlordProfile savedProfile = profiles.save(profile);

        users.findById(profile.getUserId()).ifPresent(u -> {
            u.setStatus("VERIFIED".equals(status) ? UserStatus.ACTIVE : UserStatus.LOCKED);
            users.save(u);
        });

        return ok(profileView(savedProfile));
    }
}
