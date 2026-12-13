package com.rental.room.service.impl;

import com.rental.room.dto.BoardingHouseResponse;
import com.rental.room.dto.CreateBoardingHouseRequest;
import com.rental.room.dto.DistrictSummaryResponse;
import com.rental.room.entity.BoardingHouse;
import com.rental.room.entity.Building;
import com.rental.room.entity.Floor;
import com.rental.room.entity.Room;
import com.rental.room.entity.RoomStatus;
import com.rental.room.exception.AppException;
import com.rental.room.repository.BoardingHouseRepository;
import com.rental.room.service.BoardingHouseService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.RestTemplate;

import java.math.BigDecimal;
import java.text.Collator;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class BoardingHouseServiceImpl implements BoardingHouseService {

    public static final String UNASSIGNED_DISTRICT = "Khu vực khác";

    private final BoardingHouseRepository boardingHouseRepository;
    private final RestTemplate restTemplate = new RestTemplate();

    @Value("${services.notification.url:http://127.0.0.1:8089}")
    private String notificationServiceUrl = "http://127.0.0.1:8089";

    @Value("${services.auth.url:http://127.0.0.1:8081}")
    private String authServiceUrl = "http://127.0.0.1:8081";

    @Override
    @Transactional
    public BoardingHouseResponse createBoardingHouse(CreateBoardingHouseRequest request) {
        BoardingHouse boardingHouse = BoardingHouse.builder()
                .ownerId(request.getOwnerId())
                .name(request.getName().trim())
                .code(request.getCode())
                .managerName(request.getManagerName())
                .managerUsername(request.getManagerUsername())
                .createdBy(request.getCreatedBy())
                .status("PENDING_APPROVAL")
                .imageUrl(request.getImageUrl())
                .totalFloors(request.getTotalFloors())
                .totalRooms(request.getTotalRooms())

                .address(request.getAddress().trim())
                .ward(trimToNull(request.getWard()))
                .district(trimToNull(request.getDistrict()))
                .city(trimToNull(request.getCity()))
                .managerPhone(request.getManagerPhone() != null ? request.getManagerPhone().trim() : null)
                .buildings(new ArrayList<>())
                .build();

        Building defaultBuilding = Building.builder()
                .boardingHouse(boardingHouse)
                .name("Tòa A")
                .floors(new ArrayList<>())
                .build();

        Floor defaultFloor1 = Floor.builder()
                .building(defaultBuilding)
                .floorNumber(1)
                .rooms(new ArrayList<>())
                .build();

        defaultBuilding.getFloors().add(defaultFloor1);
        boardingHouse.getBuildings().add(defaultBuilding);

        BoardingHouse saved = boardingHouseRepository.save(boardingHouse);
        notifyAdminsHousePending(saved);
        return mapToResponse(saved);
    }

    @Override
    @Transactional(readOnly = true)
    public List<BoardingHouseResponse> getAllBoardingHouses() {
        return boardingHouseRepository.findAll().stream()
                .map(this::mapToResponse)
                .collect(Collectors.toList());
    }

    @Override
    @Transactional(readOnly = true)
    public List<BoardingHouseResponse> getAllBoardingHouses(String district, String status) {
        String normalizedDistrict = trimToNull(district);
        String normalizedStatus = trimToNull(status);
        return boardingHouseRepository.findAll().stream()
                .filter(house -> {
                    if (normalizedStatus != null) {
                        String houseStatus = house.getStatus() != null ? house.getStatus() : "ACTIVE";
                        if (!houseStatus.equalsIgnoreCase(normalizedStatus)) {
                            return false;
                        }
                    }
                    if (normalizedDistrict != null) {
                        return resolveDistrict(house).equalsIgnoreCase(normalizedDistrict);
                    }
                    return true;
                })
                .map(this::mapToResponse)
                .collect(Collectors.toList());
    }

    @Override
    @Transactional(readOnly = true)
    public List<DistrictSummaryResponse> getDistrictSummaries() {
        List<BoardingHouse> activeHouses = boardingHouseRepository.findAll().stream()
                .filter(house -> house.getStatus() == null || "ACTIVE".equalsIgnoreCase(house.getStatus()))
                .collect(Collectors.toList());

        Map<String, List<BoardingHouse>> grouped = new LinkedHashMap<>();
        Map<String, String> displayLabels = new LinkedHashMap<>();
        for (BoardingHouse house : activeHouses) {
            String districtLabel = resolveDistrict(house);
            String key = districtLabel.toLowerCase(Locale.ROOT);
            displayLabels.putIfAbsent(key, districtLabel);
            grouped.computeIfAbsent(key, k -> new ArrayList<>()).add(house);
        }

        Collator collator = Collator.getInstance(Locale.forLanguageTag("vi-VN"));
        return grouped.entrySet().stream()
                .map(entry -> {
                    String districtLabel = displayLabels.get(entry.getKey());
                    List<BoardingHouse> houses = entry.getValue();
                    List<Room> rooms = houses.stream()
                            .filter(h -> h.getBuildings() != null)
                            .flatMap(h -> h.getBuildings().stream())
                            .filter(b -> b.getFloors() != null)
                            .flatMap(b -> b.getFloors().stream())
                            .filter(f -> f.getRooms() != null)
                            .flatMap(f -> f.getRooms().stream())
                            .collect(Collectors.toList());

                    int availableCount = (int) rooms.stream()
                            .filter(r -> r.getStatus() == RoomStatus.AVAILABLE)
                            .count();

                    BigDecimal minPrice = rooms.stream()
                            .map(Room::getBasePrice)
                            .filter(p -> p != null && p.compareTo(BigDecimal.ZERO) > 0)
                            .min(BigDecimal::compareTo)
                            .orElse(BigDecimal.ZERO);

                    BigDecimal maxPrice = rooms.stream()
                            .map(Room::getBasePrice)
                            .filter(p -> p != null && p.compareTo(BigDecimal.ZERO) > 0)
                            .max(BigDecimal::compareTo)
                            .orElse(BigDecimal.ZERO);

                    return DistrictSummaryResponse.builder()
                            .district(districtLabel)
                            .houseCount(houses.size())
                            .totalRoomsCount(rooms.size())
                            .availableRoomsCount(availableCount)
                            .minPrice(minPrice)
                            .maxPrice(maxPrice)
                            .build();
                })
                .sorted((a, b) -> {
                    boolean aOther = UNASSIGNED_DISTRICT.equalsIgnoreCase(a.getDistrict());
                    boolean bOther = UNASSIGNED_DISTRICT.equalsIgnoreCase(b.getDistrict());
                    if (aOther != bOther) return aOther ? 1 : -1;
                    return collator.compare(a.getDistrict(), b.getDistrict());
                })
                .collect(Collectors.toList());
    }

    @Override
    @Transactional
    public BoardingHouseResponse updateBoardingHouse(Long id, CreateBoardingHouseRequest request) {
        BoardingHouse boardingHouse = boardingHouseRepository.findLockedById(id)
                .orElseThrow(() -> new AppException("Boarding house not found with id: " + id, HttpStatus.NOT_FOUND, "BOARDING_HOUSE_NOT_FOUND"));

        String nextStatus = request.getStatus() == null ? boardingHouse.getStatus() : request.getStatus();
        if (nextStatus == null) nextStatus = "PENDING_APPROVAL";
        if (!List.of("ACTIVE", "LOCKED", "PENDING_APPROVAL").contains(nextStatus)) {
            throw new AppException("Trạng thái cơ sở không hợp lệ.", HttpStatus.BAD_REQUEST, "INVALID_HOUSE_STATUS");
        }
        if ("PENDING_APPROVAL".equals(boardingHouse.getStatus()) && !"PENDING_APPROVAL".equals(nextStatus)) {
            throw new AppException("Cơ sở đang chờ Admin phê duyệt, không thể tự kích hoạt hoặc khóa.", HttpStatus.CONFLICT, "HOUSE_APPROVAL_REQUIRED");
        }
        if ("LOCKED".equals(nextStatus)) requireVacantHouse(boardingHouse);
        boardingHouse.setName(request.getName().trim());
        boardingHouse.setAddress(request.getAddress().trim());
        if (request.getWard() != null) boardingHouse.setWard(trimToNull(request.getWard()));
        if (request.getDistrict() != null) boardingHouse.setDistrict(trimToNull(request.getDistrict()));
        if (request.getCity() != null) boardingHouse.setCity(trimToNull(request.getCity()));
        boardingHouse.setManagerPhone(request.getManagerPhone() != null ? request.getManagerPhone().trim() : null);

        boardingHouse.setCode(request.getCode());
        boardingHouse.setManagerName(request.getManagerName());
        boardingHouse.setManagerUsername(request.getManagerUsername());
        boardingHouse.setCreatedBy(request.getCreatedBy());
        boardingHouse.setStatus(nextStatus);
        boardingHouse.setImageUrl(request.getImageUrl());
        boardingHouse.setTotalFloors(request.getTotalFloors());
        boardingHouse.setTotalRooms(request.getTotalRooms());
        BoardingHouse updated = boardingHouseRepository.save(boardingHouse);
        return mapToResponse(updated);
    }

    @Override
    @Transactional
    public BoardingHouseResponse approveBoardingHouse(Long id) {
        BoardingHouse house = boardingHouseRepository.findLockedById(id)
                .orElseThrow(() -> new AppException("Không tìm thấy cơ sở.", HttpStatus.NOT_FOUND, "BOARDING_HOUSE_NOT_FOUND"));
        if (!"PENDING_APPROVAL".equals(house.getStatus())) {
            throw new AppException("Chỉ phê duyệt cơ sở đang chờ duyệt.", HttpStatus.CONFLICT, "HOUSE_NOT_PENDING");
        }
        house.setStatus("ACTIVE");
        BoardingHouse saved = boardingHouseRepository.save(house);
        if (saved.getOwnerId() != null) {
            sendNotification(
                    saved.getOwnerId(),
                    "Cơ sở nhà trọ đã được phê duyệt",
                    "Cơ sở \"" + saved.getName() + "\" đã được Quản trị viên phê duyệt và chuyển sang trạng thái Đang hoạt động.",
                    "HOUSE_APPROVED"
            );
        }
        return mapToResponse(saved);
    }

    @Override
    @Transactional
    public void deleteBoardingHouse(Long id) {
        BoardingHouse boardingHouse = boardingHouseRepository.findLockedById(id)
                .orElseThrow(() -> new AppException("Boarding house not found with id: " + id, HttpStatus.NOT_FOUND, "BOARDING_HOUSE_NOT_FOUND"));

        requireVacantHouse(boardingHouse);
        if (boardingHouse.getBuildings().stream().flatMap(building -> building.getFloors().stream())
                .flatMap(floor -> floor.getRooms().stream()).anyMatch(room -> room.getStatus() == RoomStatus.MAINTENANCE)) {
            throw new AppException("Cơ sở còn phiếu bảo trì ngừng cho thuê. Vui lòng hoàn tất trước khi xóa.", HttpStatus.CONFLICT, "HOUSE_MAINTENANCE");
        }
        String managerLabel = resolveManagerLabel(boardingHouse);
        String houseName = boardingHouse.getName();
        String houseCode = boardingHouse.getCode();
        String houseAddress = boardingHouse.getAddress();
        boardingHouseRepository.delete(boardingHouse);
        CompletableFuture.runAsync(() -> notifyAdminsHouseDeleted(managerLabel, houseName, houseCode, houseAddress));
    }

    private void requireVacantHouse(BoardingHouse house) {
        boolean reserved = house.getBuildings().stream().flatMap(building -> building.getFloors().stream())
                .flatMap(floor -> floor.getRooms().stream()).anyMatch(room -> room.getStatus() == RoomStatus.HOLDING);
        if (reserved) throw new AppException("Cơ sở còn phòng đặt cọc. Vui lòng xử lý các đơn đặt cọc trước khi khóa hoặc xóa.", HttpStatus.CONFLICT, "HOUSE_RESERVED");
        boolean occupied = house.getBuildings().stream()
                .flatMap(building -> building.getFloors().stream())
                .flatMap(floor -> floor.getRooms().stream())
                .anyMatch(room -> room.getStatus() == RoomStatus.OCCUPIED);
        if (occupied) {
            throw new AppException("Cơ sở còn người thuê. Vui lòng trả hết phòng trước khi khóa hoặc xóa cơ sở.",
                    HttpStatus.CONFLICT, "HOUSE_OCCUPIED");
        }
    }

    private BoardingHouseResponse mapToResponse(BoardingHouse entity) {
        return BoardingHouseResponse.builder()
                .id(entity.getId())
                .ownerId(entity.getOwnerId())
                .code(entity.getCode())
                .managerName(entity.getManagerName())
                .managerUsername(entity.getManagerUsername())
                .createdBy(entity.getCreatedBy())
                .status(entity.getStatus())
                .imageUrl(entity.getImageUrl())
                .totalFloors(entity.getTotalFloors())
                .totalRooms(entity.getTotalRooms())

                .name(entity.getName())
                .address(entity.getAddress())
                .ward(entity.getWard())
                .district(entity.getDistrict())
                .city(entity.getCity())
                .managerPhone(entity.getManagerPhone())
                .totalBuildings(entity.getBuildings() != null ? entity.getBuildings().size() : 0)
                .createdAt(entity.getCreatedAt())
                .build();
    }

    private String resolveDistrict(BoardingHouse house) {
        String d = trimToNull(house.getDistrict());
        return d != null ? d : UNASSIGNED_DISTRICT;
    }

    private String resolveManagerLabel(BoardingHouse house) {
        if (trimToNull(house.getManagerName()) != null) return house.getManagerName().trim();
        if (trimToNull(house.getManagerUsername()) != null) return "@" + house.getManagerUsername().trim();
        if (trimToNull(house.getCreatedBy()) != null) return "@" + house.getCreatedBy().trim();
        return "Chủ trọ #" + house.getOwnerId();
    }

    private void notifyAdminsHousePending(BoardingHouse house) {
        String managerLabel = resolveManagerLabel(house);
        String title = "Đơn duyệt cơ sở trọ mới chờ phê duyệt";
        String content = "Chủ trọ " + managerLabel + " vừa gửi đơn duyệt cơ sở \"" + house.getName()
                + "\" (" + house.getAddress() + "). Vui lòng vào mục Quản Trị & Duyệt Cơ Sở để phê duyệt.";
        for (Long adminId : resolveAdminIds()) {
            sendNotification(adminId, title, content, "HOUSE_PENDING");
        }
    }

    private void notifyAdminsHouseDeleted(String managerLabel, String houseName, String houseCode, String houseAddress) {
        String title = "Chủ trọ đã xóa cơ sở nhà trọ";
        String codePart = trimToNull(houseCode) != null ? " (" + houseCode.trim() + ")" : "";
        String addressPart = trimToNull(houseAddress) != null ? " tại " + houseAddress.trim() : "";
        String content = "Chủ trọ " + managerLabel + " vừa xóa cơ sở \"" + houseName + "\"" + codePart + addressPart + " khỏi hệ thống.";
        for (Long adminId : resolveAdminIds()) {
            sendNotification(adminId, title, content, "HOUSE_DELETED");
        }
    }

    private List<Long> resolveAdminIds() {
        if (authServiceUrl != null && !authServiceUrl.isBlank()) {
            try {
                Long[] ids = restTemplate.getForObject(authServiceUrl + "/internal/accounts/admins", Long[].class);
                if (ids != null && ids.length > 0) {
                    return List.of(ids);
                }
            } catch (Exception ex) {
                log.warn("Failed to resolve admin IDs from auth-service: {}", ex.getMessage());
            }
        }
        return List.of(1L);
    }

    private void sendNotification(Long userId, String title, String content, String type) {
        if (userId == null || notificationServiceUrl == null || notificationServiceUrl.isBlank()) return;
        try {
            HttpHeaders headers = new HttpHeaders();
            headers.setContentType(MediaType.APPLICATION_JSON);
            headers.set("X-User-Roles", "ROLE_ADMIN");
            HttpEntity<Map<String, Object>> entity = new HttpEntity<>(
                    Map.of("userId", userId, "title", title, "content", content, "type", type),
                    headers
            );
            restTemplate.postForObject(notificationServiceUrl + "/api/notifications", entity, Map.class);
        } catch (Exception ex) {
            log.warn("Failed to send notification to user {}: {}", userId, ex.getMessage());
        }
    }

    private String trimToNull(String value) {
        if (value == null) return null;
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
