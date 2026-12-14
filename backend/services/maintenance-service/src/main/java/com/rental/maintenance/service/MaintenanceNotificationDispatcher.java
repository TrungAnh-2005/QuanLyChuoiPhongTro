package com.rental.maintenance.service;

import com.rental.maintenance.entity.MaintenanceRequest;
import com.rental.maintenance.entity.MaintenanceStatus;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestTemplate;

import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.concurrent.CompletableFuture;

@Component
@Slf4j
public class MaintenanceNotificationDispatcher {

    private static final Set<String> ACTIVE_CONTRACT_STATUSES = Set.of("ACTIVE", "EXPIRING_SOON");
    private static final Set<String> INACTIVE_MEMBER_STATUSES = Set.of("MOVED_OUT", "INACTIVE", "LEFT", "TERMINATED");

    @Value("${services.room.url:http://127.0.0.1:8082}")
    private String roomServiceUrl = "http://127.0.0.1:8082";

    @Value("${services.tenant.url:http://127.0.0.1:8083}")
    private String tenantServiceUrl = "http://127.0.0.1:8083";

    @Value("${services.contract.url:http://127.0.0.1:8084}")
    private String contractServiceUrl = "http://127.0.0.1:8084";

    @Value("${services.notification.url:http://127.0.0.1:8089}")
    private String notificationServiceUrl = "http://127.0.0.1:8089";

    private final RestTemplate restTemplate;

    public MaintenanceNotificationDispatcher() {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(3000);
        factory.setReadTimeout(5000);
        this.restTemplate = new RestTemplate(factory);
    }

    private record RoomInfo(String roomNumber, String houseName, Long ownerId) {
    }

    private record TenantInfo(Long id, Long userId, String fullName) {
    }

    public void notifyCreated(MaintenanceRequest ticket) {
        if (ticket == null || ticket.getRoomId() == null) {
            return;
        }
        MaintenanceRequest snapshot = snapshotOf(ticket);
        CompletableFuture.runAsync(() -> {
            try {
                dispatchCreated(snapshot);
            } catch (Exception ex) {
                log.warn("Failed to dispatch maintenance created notifications for ticket {}: {}",
                        snapshot.getId(), ex.getMessage());
            }
        });
    }

    public void notifyStatusUpdated(MaintenanceRequest ticket, MaintenanceStatus previousStatus) {
        if (ticket == null || ticket.getRoomId() == null || ticket.getStatus() == null
                || ticket.getStatus() == previousStatus) {
            return;
        }
        MaintenanceRequest snapshot = snapshotOf(ticket);
        CompletableFuture.runAsync(() -> {
            try {
                dispatchStatusUpdated(snapshot, previousStatus);
            } catch (Exception ex) {
                log.warn("Failed to dispatch maintenance status notifications for ticket {}: {}",
                        snapshot.getId(), ex.getMessage());
            }
        });
    }

    private void dispatchCreated(MaintenanceRequest ticket) {
        RoomInfo roomInfo = fetchRoomInfo(ticket.getRoomId());
        Map<Long, TenantInfo> tenantsById = fetchTenantsById();
        Set<Long> residentTenantIds = resolveActiveRoomTenantIds(ticket.getRoomId(), ticket.getTenantId());

        String roomLabel = formatRoomLabel(ticket.getRoomId(), roomInfo);
        String houseSuffix = formatHouseSuffix(roomInfo);

        TenantInfo reporterInfo = ticket.getTenantId() != null ? tenantsById.get(ticket.getTenantId()) : null;
        Long reporterUserId = reporterInfo != null ? reporterInfo.userId() : null;
        String reporterName = (reporterInfo != null && reporterInfo.fullName() != null && !reporterInfo.fullName().isBlank())
                ? reporterInfo.fullName()
                : (ticket.getTenantId() == null ? "Quản lý" : "Khách thuê");

        Set<Long> sentUserIds = new HashSet<>();

        if (roomInfo != null && roomInfo.ownerId() != null && ticket.getTenantId() != null) {
            sendNotification(
                    roomInfo.ownerId(),
                    "Yêu cầu sửa chữa mới - " + roomLabel,
                    reporterName + " vừa báo sự cố tại " + roomLabel + houseSuffix + ": " + safeTitle(ticket.getTitle()) + ".",
                    "MAINTENANCE_CREATED"
            );
            sentUserIds.add(roomInfo.ownerId());
        }

        for (Long tenantId : residentTenantIds) {
            TenantInfo tenant = tenantsById.get(tenantId);
            if (tenant == null || tenant.userId() == null) {
                continue;
            }
            if (Objects.equals(tenant.userId(), reporterUserId) || sentUserIds.contains(tenant.userId())) {
                continue;
            }
            sendNotification(
                    tenant.userId(),
                    roomLabel + " có yêu cầu sửa chữa mới",
                    reporterName + " vừa gửi yêu cầu sửa chữa tại " + roomLabel + houseSuffix + ": " + safeTitle(ticket.getTitle()) + ".",
                    "MAINTENANCE_CREATED"
            );
            sentUserIds.add(tenant.userId());
        }
    }

    private void dispatchStatusUpdated(MaintenanceRequest ticket, MaintenanceStatus previousStatus) {
        MaintenanceStatus status = ticket.getStatus();
        if (status == null || status == previousStatus) {
            return;
        }

        RoomInfo roomInfo = fetchRoomInfo(ticket.getRoomId());
        Map<Long, TenantInfo> tenantsById = fetchTenantsById();
        Set<Long> residentTenantIds = resolveActiveRoomTenantIds(ticket.getRoomId(), ticket.getTenantId());

        String roomLabel = formatRoomLabel(ticket.getRoomId(), roomInfo);
        String houseSuffix = formatHouseSuffix(roomInfo);
        String titleText = safeTitle(ticket.getTitle());

        String type;
        String title;
        String content;
        if (status == MaintenanceStatus.COMPLETED || status == MaintenanceStatus.RESOLVED) {
            type = "MAINTENANCE_COMPLETED";
            title = "Sự cố " + roomLabel + " đã được sửa xong";
            content = "Quản lý đã hoàn tất sửa chữa sự cố \"" + titleText + "\" tại " + roomLabel + houseSuffix + ".";
        } else if (status == MaintenanceStatus.IN_PROGRESS) {
            type = "MAINTENANCE_IN_PROGRESS";
            title = roomLabel + " đang được sửa chữa";
            content = "Quản lý đã tiếp nhận và đang xử lý sự cố \"" + titleText + "\" tại " + roomLabel + houseSuffix + ".";
        } else if (status == MaintenanceStatus.REJECTED || status == MaintenanceStatus.CANCELLED) {
            type = "MAINTENANCE";
            String stateLabel = status == MaintenanceStatus.REJECTED ? "Từ chối" : "Đã hủy";
            title = "Yêu cầu sửa chữa " + roomLabel + (status == MaintenanceStatus.REJECTED ? " bị từ chối" : " đã hủy");
            content = "Yêu cầu sửa chữa \"" + titleText + "\" tại " + roomLabel + houseSuffix + " đã chuyển sang trạng thái " + stateLabel + ".";
        } else {
            return;
        }

        Set<Long> residentUserIds = new LinkedHashSet<>();
        for (Long tenantId : residentTenantIds) {
            TenantInfo tenant = tenantsById.get(tenantId);
            if (tenant != null && tenant.userId() != null) {
                residentUserIds.add(tenant.userId());
            }
        }

        for (Long userId : residentUserIds) {
            sendNotification(userId, title, content, type);
        }
    }

    private RoomInfo fetchRoomInfo(Long roomId) {
        if (roomId == null || roomServiceUrl == null || roomServiceUrl.isBlank()) {
            return null;
        }
        try {
            Map<?, ?> response = restTemplate.getForObject(roomServiceUrl + "/api/rooms/" + roomId, Map.class);
            Map<String, Object> data = extractMap(response == null ? null : response.get("data"));
            if (data == null) {
                return null;
            }
            return new RoomInfo(
                    asString(data.get("roomNumber")),
                    asString(data.get("boardingHouseName")),
                    asLong(data.get("boardingHouseOwnerId"))
            );
        } catch (Exception ex) {
            log.debug("Could not fetch room {} for maintenance notification: {}", roomId, ex.getMessage());
            return null;
        }
    }

    private Map<Long, TenantInfo> fetchTenantsById() {
        Map<Long, TenantInfo> map = new HashMap<>();
        if (tenantServiceUrl == null || tenantServiceUrl.isBlank()) {
            return map;
        }
        try {
            Map<?, ?> response = restTemplate.getForObject(tenantServiceUrl + "/api/tenants", Map.class);
            List<?> items = extractList(response == null ? null : response.get("data"));
            for (Object item : items) {
                Map<String, Object> row = extractMap(item);
                if (row == null) {
                    continue;
                }
                Long id = asLong(row.get("id"));
                Long userId = asLong(row.get("userId"));
                String fullName = asString(row.get("fullName"));
                if (id != null) {
                    map.put(id, new TenantInfo(id, userId, fullName));
                }
            }
        } catch (Exception ex) {
            log.debug("Could not fetch tenants for maintenance notification: {}", ex.getMessage());
        }
        return map;
    }

    private Set<Long> resolveActiveRoomTenantIds(Long roomId, Long reporterTenantId) {
        Set<Long> tenantIds = new LinkedHashSet<>();
        if (reporterTenantId != null) {
            tenantIds.add(reporterTenantId);
        }
        if (roomId == null) {
            return tenantIds;
        }

        if (contractServiceUrl != null && !contractServiceUrl.isBlank()) {
            try {
                Map<?, ?> response = restTemplate.getForObject(contractServiceUrl + "/api/contracts", Map.class);
                List<?> items = extractList(response == null ? null : response.get("data"));
                for (Object item : items) {
                    Map<String, Object> contract = extractMap(item);
                    if (contract == null) {
                        continue;
                    }
                    Long contractRoomId = asLong(contract.get("roomId"));
                    Long contractTenantId = asLong(contract.get("tenantId"));
                    String status = asUpperString(contract.get("status"));
                    if (Objects.equals(roomId, contractRoomId)
                            && contractTenantId != null
                            && ACTIVE_CONTRACT_STATUSES.contains(status)) {
                        tenantIds.add(contractTenantId);
                    }
                }
            } catch (Exception ex) {
                log.debug("Could not fetch contracts for room {} maintenance notification: {}", roomId, ex.getMessage());
            }
        }

        if (tenantServiceUrl != null && !tenantServiceUrl.isBlank()) {
            try {
                Map<?, ?> response = restTemplate.getForObject(tenantServiceUrl + "/api/tenants/members", Map.class);
                List<?> items = extractList(response == null ? null : response.get("data"));
                for (Object item : items) {
                    Map<String, Object> member = extractMap(item);
                    if (member == null) {
                        continue;
                    }
                    Long memberRoomId = asLong(member.get("roomId"));
                    Long memberTenantId = asLong(member.get("tenantId"));
                    String status = asUpperString(member.get("status"));
                    if (Objects.equals(roomId, memberRoomId)
                            && memberTenantId != null
                            && !INACTIVE_MEMBER_STATUSES.contains(status)) {
                        tenantIds.add(memberTenantId);
                    }
                }
            } catch (Exception ex) {
                log.debug("Could not fetch room members for room {} maintenance notification: {}", roomId, ex.getMessage());
            }
        }

        return tenantIds;
    }

    private void sendNotification(Long userId, String title, String content, String type) {
        if (userId == null || notificationServiceUrl == null || notificationServiceUrl.isBlank()) {
            return;
        }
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
            log.warn("Failed to send {} notification to user {}: {}", type, userId, ex.getMessage());
        }
    }

    private MaintenanceRequest snapshotOf(MaintenanceRequest ticket) {
        return MaintenanceRequest.builder()
                .id(ticket.getId())
                .roomId(ticket.getRoomId())
                .tenantId(ticket.getTenantId())
                .title(ticket.getTitle())
                .status(ticket.getStatus())
                .blocksRental(ticket.getBlocksRental())
                .build();
    }

    private String formatRoomLabel(Long roomId, RoomInfo roomInfo) {
        if (roomInfo != null && roomInfo.roomNumber() != null && !roomInfo.roomNumber().isBlank()) {
            return "Phòng " + roomInfo.roomNumber().trim();
        }
        return "Phòng #" + roomId;
    }

    private String formatHouseSuffix(RoomInfo roomInfo) {
        if (roomInfo != null && roomInfo.houseName() != null && !roomInfo.houseName().isBlank()) {
            return " (" + roomInfo.houseName().trim() + ")";
        }
        return "";
    }

    private String safeTitle(String title) {
        return (title != null && !title.isBlank()) ? title.trim() : "Yêu cầu sửa chữa";
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> extractMap(Object value) {
        if (value instanceof Map<?, ?> map) {
            return (Map<String, Object>) map;
        }
        return null;
    }

    private List<?> extractList(Object value) {
        if (value instanceof List<?> list) {
            return list;
        }
        return List.of();
    }

    private Long asLong(Object value) {
        if (value instanceof Number number) {
            return number.longValue();
        }
        if (value instanceof String str && !str.isBlank()) {
            try {
                return Long.parseLong(str.trim());
            } catch (NumberFormatException ignored) {
                return null;
            }
        }
        return null;
    }

    private String asString(Object value) {
        return value != null ? String.valueOf(value) : null;
    }

    private String asUpperString(Object value) {
        return value != null ? String.valueOf(value).trim().toUpperCase(Locale.ROOT) : "";
    }
}
