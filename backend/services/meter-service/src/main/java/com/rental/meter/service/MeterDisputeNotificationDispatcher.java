package com.rental.meter.service;

import com.rental.meter.entity.MeterDispute;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestTemplate;

import java.math.BigDecimal;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.concurrent.CompletableFuture;

@Component
@Slf4j
public class MeterDisputeNotificationDispatcher {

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

    @Autowired
    public MeterDisputeNotificationDispatcher() {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(3000);
        factory.setReadTimeout(15000);
        this.restTemplate = new RestTemplate(factory);
    }

    MeterDisputeNotificationDispatcher(RestTemplate restTemplate) {
        this.restTemplate = restTemplate;
    }

    private record RoomInfo(String roomNumber, String houseName, Long ownerId) {
    }

    private record TenantInfo(Long id, Long userId, String fullName) {
    }

    private record RoomResidents(String reporterName, Long reporterUserId, Set<Long> residentUserIds) {
    }

    private record DisputeSnapshot(
            Long id,
            Long roomId,
            Long tenantId,
            String recordedPeriod,
            String meterType,
            BigDecimal systemReading,
            BigDecimal reportedReading,
            String note,
            String status,
            String resolutionNotes,
            BigDecimal adjustedReading,
            BigDecimal refundAmount,
            String refundReference
    ) {
        static DisputeSnapshot from(MeterDispute dispute) {
            return new DisputeSnapshot(
                    dispute.getId(),
                    dispute.getRoomId(),
                    dispute.getTenantId(),
                    dispute.getRecordedPeriod(),
                    dispute.getMeterType(),
                    dispute.getSystemReading(),
                    dispute.getReportedReading(),
                    dispute.getNote(),
                    dispute.getStatus(),
                    dispute.getResolutionNotes(),
                    dispute.getAdjustedReading(),
                    dispute.getRefundAmount(),
                    dispute.getRefundReference()
            );
        }
    }

    public void notifyDisputeCreated(MeterDispute dispute) {
        if (dispute == null || dispute.getRoomId() == null) {
            return;
        }
        DisputeSnapshot snapshot = DisputeSnapshot.from(dispute);
        CompletableFuture.runAsync(() -> dispatchDisputeCreatedSync(snapshot));
    }

    public void notifyDisputeCreatedSync(MeterDispute dispute) {
        if (dispute == null || dispute.getRoomId() == null) {
            return;
        }
        dispatchDisputeCreatedSync(DisputeSnapshot.from(dispute));
    }

    public void notifyDisputeResolved(MeterDispute dispute) {
        if (dispute == null || dispute.getRoomId() == null) {
            return;
        }
        DisputeSnapshot snapshot = DisputeSnapshot.from(dispute);
        CompletableFuture.runAsync(() -> dispatchDisputeResolvedSync(snapshot));
    }

    public void notifyDisputeResolvedSync(MeterDispute dispute) {
        if (dispute == null || dispute.getRoomId() == null) {
            return;
        }
        dispatchDisputeResolvedSync(DisputeSnapshot.from(dispute));
    }

    void dispatchDisputeCreatedSync(DisputeSnapshot snapshot) {
        try {
            RoomInfo roomInfo = fetchRoomInfo(snapshot.roomId());
            RoomResidents residents = resolveRoomResidents(snapshot.roomId(), snapshot.tenantId());
            Long ownerId = roomInfo != null ? roomInfo.ownerId() : null;

            String reporterName = residents.reporterName();
            String meterLabel = formatMeterLabel(snapshot.meterType());
            String periodLabel = formatPeriod(snapshot.recordedPeriod());
            String roomLabel = formatRoomLabel(snapshot.roomId(), roomInfo);
            String houseSuffix = formatHouseSuffix(roomInfo);
            String readingDetails = formatReadingDetails(snapshot.systemReading(), snapshot.reportedReading());
            String noteSuffix = (snapshot.note() != null && !snapshot.note().isBlank())
                    ? " (" + snapshot.note().trim() + ")"
                    : "";

            String baseSentence = reporterName + " vừa gửi khiếu nại chỉ số " + meterLabel
                    + (periodLabel != null ? " kỳ " + periodLabel : "")
                    + " của " + roomLabel + houseSuffix
                    + readingDetails + noteSuffix + ".";

            if (ownerId != null) {
                String staffTitle = "Khiếu nại chỉ số " + meterLabel + " - " + roomLabel;
                sendNotification(ownerId, staffTitle, baseSentence, "METER_DISPUTE_CREATED");
            } else {
                log.debug("No boarding house owner found for room {}, skipping staff dispute notification",
                        snapshot.roomId());
            }

            String roommateTitle = roomLabel + " có khiếu nại chỉ số " + meterLabel;
            String roommateContent = baseSentence + " Cả phòng có thể theo dõi tiến độ tại mục Bảo trì & Sự cố.";
            for (Long residentUserId : residents.residentUserIds()) {
                if (Objects.equals(residentUserId, residents.reporterUserId())
                        || Objects.equals(residentUserId, ownerId)) {
                    continue;
                }
                sendNotification(residentUserId, roommateTitle, roommateContent, "METER_DISPUTE_CREATED");
            }
        } catch (Exception ex) {
            log.warn("Failed to dispatch meter dispute created notification for dispute {}: {}",
                    snapshot.id(), ex.getMessage());
        }
    }

    void dispatchDisputeResolvedSync(DisputeSnapshot snapshot) {
        String normalizedStatus = asUpperString(snapshot.status());
        if (!"RESOLVED".equals(normalizedStatus) && !"REJECTED".equals(normalizedStatus)) {
            return;
        }
        try {
            RoomInfo roomInfo = fetchRoomInfo(snapshot.roomId());
            RoomResidents residents = resolveRoomResidents(snapshot.roomId(), snapshot.tenantId());
            Long ownerId = roomInfo != null ? roomInfo.ownerId() : null;

            String meterLabel = formatMeterLabel(snapshot.meterType());
            String periodLabel = formatPeriod(snapshot.recordedPeriod());
            String roomLabel = formatRoomLabel(snapshot.roomId(), roomInfo);
            String houseSuffix = formatHouseSuffix(roomInfo);
            String resolutionNotes = snapshot.resolutionNotes() != null ? snapshot.resolutionNotes().trim() : "";

            String type;
            String title;
            StringBuilder content = new StringBuilder();
            if ("RESOLVED".equals(normalizedStatus)) {
                type = "METER_DISPUTE_RESOLVED";
                title = "Khiếu nại chỉ số " + meterLabel + " - " + roomLabel + " đã được xử lý";
                content.append("Quản lý đã xử lý khiếu nại chỉ số ").append(meterLabel);
                if (periodLabel != null) {
                    content.append(" kỳ ").append(periodLabel);
                }
                content.append(" của ").append(roomLabel).append(houseSuffix);
                if (!resolutionNotes.isBlank()) {
                    content.append(": ").append(ensureTrailingPeriod(resolutionNotes));
                } else {
                    String adjustedText = formatDecimal(snapshot.adjustedReading());
                    if (adjustedText != null) {
                        content.append(" (chỉ số chốt lại: ").append(adjustedText).append(").");
                    } else {
                        content.append(".");
                    }
                }
            } else {
                type = "METER_DISPUTE_REJECTED";
                title = "Khiếu nại chỉ số " + meterLabel + " - " + roomLabel + " bị từ chối";
                content.append("Quản lý đã từ chối khiếu nại chỉ số ").append(meterLabel);
                if (periodLabel != null) {
                    content.append(" kỳ ").append(periodLabel);
                }
                content.append(" của ").append(roomLabel).append(houseSuffix);
                if (!resolutionNotes.isBlank()) {
                    content.append(": ").append(ensureTrailingPeriod(resolutionNotes));
                } else {
                    content.append(".");
                }
            }

            String body = content.toString();
            for (Long residentUserId : residents.residentUserIds()) {
                if (Objects.equals(residentUserId, ownerId)) {
                    continue;
                }
                sendNotification(residentUserId, title, body, type);
            }
        } catch (Exception ex) {
            log.warn("Failed to dispatch meter dispute resolved notification for dispute {}: {}",
                    snapshot.id(), ex.getMessage());
        }
    }

    private RoomResidents resolveRoomResidents(Long roomId, Long reporterTenantId) {
        Map<Long, TenantInfo> tenantsById = fetchTenantsById();
        Set<Long> tenantIds = new LinkedHashSet<>();
        if (reporterTenantId != null) {
            tenantIds.add(reporterTenantId);
        }

        if (roomId != null && contractServiceUrl != null && !contractServiceUrl.isBlank()) {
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
                log.debug("Could not fetch contracts for room {} meter dispute notification: {}", roomId, ex.getMessage());
            }
        }

        if (roomId != null && tenantServiceUrl != null && !tenantServiceUrl.isBlank()) {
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
                log.debug("Could not fetch room members for room {} meter dispute notification: {}", roomId, ex.getMessage());
            }
        }

        Set<Long> userIds = new LinkedHashSet<>();
        for (Long tenantId : tenantIds) {
            TenantInfo info = tenantsById.get(tenantId);
            if (info != null && info.userId() != null) {
                userIds.add(info.userId());
            }
        }

        TenantInfo reporter = reporterTenantId != null ? tenantsById.get(reporterTenantId) : null;
        String reporterName = (reporter != null && reporter.fullName() != null && !reporter.fullName().isBlank())
                ? reporter.fullName().trim()
                : "Khách thuê";
        Long reporterUserId = reporter != null ? reporter.userId() : null;
        return new RoomResidents(reporterName, reporterUserId, userIds);
    }

    private Map<Long, TenantInfo> fetchTenantsById() {
        Map<Long, TenantInfo> result = new HashMap<>();
        if (tenantServiceUrl == null || tenantServiceUrl.isBlank()) {
            return result;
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
                if (id == null) {
                    continue;
                }
                result.put(id, new TenantInfo(id, asLong(row.get("userId")), asString(row.get("fullName"))));
            }
        } catch (Exception ex) {
            log.debug("Could not fetch tenants for meter dispute notification: {}", ex.getMessage());
        }
        return result;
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
            Long ownerId = asLong(data.get("boardingHouseOwnerId"));
            if (ownerId == null) {
                ownerId = asLong(data.get("ownerId"));
            }
            Long houseId = asLong(data.get("boardingHouseId"));
            if (ownerId == null && houseId != null) {
                Map<?, ?> houseResp = restTemplate.getForObject(
                        roomServiceUrl + "/api/boarding-houses/" + houseId, Map.class);
                Map<String, Object> houseData = extractMap(houseResp == null ? null : houseResp.get("data"));
                if (houseData != null) {
                    ownerId = asLong(houseData.get("ownerId"));
                }
            }
            return new RoomInfo(
                    asString(data.get("roomNumber")),
                    asString(data.get("boardingHouseName")),
                    ownerId
            );
        } catch (Exception ex) {
            log.debug("Could not fetch room {} for meter dispute notification: {}", roomId, ex.getMessage());
            return null;
        }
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

    private String ensureTrailingPeriod(String text) {
        if (text == null || text.isBlank()) {
            return "";
        }
        String trimmed = text.trim();
        char last = trimmed.charAt(trimmed.length() - 1);
        if (last == '.' || last == '!' || last == '?') {
            return trimmed;
        }
        return trimmed + ".";
    }

    private String asUpperString(Object value) {
        String str = asString(value);
        return str != null ? str.trim().toUpperCase(Locale.ROOT) : "";
    }

    private String formatMeterLabel(String meterType) {
        if (meterType == null) {
            return "điện nước";
        }
        return switch (meterType.trim().toUpperCase(Locale.ROOT)) {
            case "ELECTRICITY" -> "điện";
            case "WATER" -> "nước";
            default -> "điện nước";
        };
    }

    private String formatPeriod(String recordedPeriod) {
        if (recordedPeriod == null || recordedPeriod.isBlank()) {
            return null;
        }
        String trimmed = recordedPeriod.trim();
        if (trimmed.length() == 7 && trimmed.charAt(4) == '-') {
            return trimmed.substring(5) + "/" + trimmed.substring(0, 4);
        }
        return trimmed;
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

    private String formatReadingDetails(BigDecimal systemReading, BigDecimal reportedReading) {
        String sys = formatDecimal(systemReading);
        String rep = formatDecimal(reportedReading);
        if (sys != null && rep != null) {
            return " (hệ thống: " + sys + " → phản ánh: " + rep + ")";
        }
        if (rep != null) {
            return " (chỉ số phản ánh: " + rep + ")";
        }
        return "";
    }

    private String formatDecimal(BigDecimal value) {
        if (value == null) {
            return null;
        }
        BigDecimal normalized = value.stripTrailingZeros();
        if (normalized.scale() < 0) {
            normalized = normalized.setScale(0);
        }
        return normalized.toPlainString();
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
}
