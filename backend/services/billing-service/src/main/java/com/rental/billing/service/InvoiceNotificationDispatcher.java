package com.rental.billing.service;

import com.rental.billing.entity.Invoice;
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
import java.text.NumberFormat;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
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
public class InvoiceNotificationDispatcher {

    private static final Set<String> ACTIVE_CONTRACT_STATUSES = Set.of("ACTIVE", "EXPIRING_SOON");
    private static final Set<String> INACTIVE_MEMBER_STATUSES = Set.of("MOVED_OUT", "INACTIVE", "LEFT", "TERMINATED");
    private static final DateTimeFormatter DUE_DATE_FORMATTER = DateTimeFormatter.ofPattern("dd/MM/yyyy");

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
    public InvoiceNotificationDispatcher() {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(3000);
        factory.setReadTimeout(5000);
        this.restTemplate = new RestTemplate(factory);
    }

    InvoiceNotificationDispatcher(RestTemplate restTemplate) {
        this.restTemplate = restTemplate;
    }

    private record RoomInfo(String roomNumber, String houseName, Long ownerId) {
    }

    private record InvoiceSnapshot(
            Long id,
            String invoiceCode,
            Long tenantId,
            Long roomId,
            Integer month,
            Integer year,
            BigDecimal totalAmount,
            LocalDate dueDate,
            String paidByName,
            String paymentMethod
    ) {
        static InvoiceSnapshot from(Invoice invoice) {
            return new InvoiceSnapshot(
                    invoice.getId(),
                    invoice.getInvoiceCode(),
                    invoice.getTenantId(),
                    invoice.getRoomId(),
                    invoice.getMonth(),
                    invoice.getYear(),
                    invoice.getTotalAmount(),
                    invoice.getDueDate(),
                    invoice.getPaidByName(),
                    invoice.getPaymentMethod()
            );
        }
    }

    public void notifyInvoiceCreated(Invoice invoice) {
        if (invoice == null || invoice.getRoomId() == null) {
            return;
        }
        InvoiceSnapshot snapshot = InvoiceSnapshot.from(invoice);
        CompletableFuture.runAsync(() -> {
            try {
                dispatchDueNotification(snapshot, "Hóa đơn tháng ");
            } catch (Exception ex) {
                log.warn("Failed to dispatch invoice created notifications for invoice {}: {}",
                        snapshot.id(), ex.getMessage());
            }
        });
    }

    public void notifyInvoiceUpdated(Invoice invoice, String reason) {
        if (invoice == null || invoice.getRoomId() == null) {
            return;
        }
        InvoiceSnapshot snapshot = InvoiceSnapshot.from(invoice);
        String reasonLabel = (reason != null && !reason.isBlank()) ? reason.trim() : "cập nhật số tiền";
        CompletableFuture.runAsync(() -> {
            try {
                RoomInfo roomInfo = fetchRoomInfo(snapshot.roomId());
                String roomLabel = formatRoomLabel(snapshot.roomId(), roomInfo);
                String houseSuffix = formatHouseSuffix(roomInfo);
                String period = formatPeriod(snapshot.month(), snapshot.year());
                String code = safeCode(snapshot.invoiceCode(), snapshot.id());
                String amountText = formatVnd(snapshot.totalAmount());

                String title = "Cập nhật hóa đơn tháng " + period + " - " + roomLabel;
                String content = "Hóa đơn " + code + " của " + roomLabel + houseSuffix
                        + " vừa được cập nhật (" + reasonLabel + "). Tổng cần thanh toán hiện tại: " + amountText + ".";

                for (Long userId : resolveRoomResidentUserIds(snapshot.roomId(), snapshot.tenantId())) {
                    sendNotification(userId, title, content, "INVOICE");
                }
            } catch (Exception ex) {
                log.warn("Failed to dispatch invoice updated notifications for invoice {}: {}",
                        snapshot.id(), ex.getMessage());
            }
        });
    }

    public void notifyInvoicePaid(Invoice invoice) {
        if (invoice == null || invoice.getRoomId() == null) {
            return;
        }
        InvoiceSnapshot snapshot = InvoiceSnapshot.from(invoice);
        CompletableFuture.runAsync(() -> dispatchInvoicePaidSync(snapshot));
    }

    void notifyInvoicePaidSync(Invoice invoice) {
        if (invoice == null || invoice.getRoomId() == null) {
            return;
        }
        dispatchInvoicePaidSync(InvoiceSnapshot.from(invoice));
    }

    void dispatchInvoicePaidSync(InvoiceSnapshot snapshot) {
        try {
            RoomInfo roomInfo = fetchRoomInfo(snapshot.roomId());
            String roomLabel = formatRoomLabel(snapshot.roomId(), roomInfo);
            String houseSuffix = formatHouseSuffix(roomInfo);
            String period = formatPeriod(snapshot.month(), snapshot.year());
            String code = safeCode(snapshot.invoiceCode(), snapshot.id());
            String amountText = formatVnd(snapshot.totalAmount());

            String title = "Hóa đơn tháng " + period + " - " + roomLabel + " đã thanh toán";
            String payerPart = (snapshot.paidByName() != null && !snapshot.paidByName().isBlank())
                    ? (snapshot.paidByName().trim() + " đã thanh toán hóa đơn ")
                    : "Hóa đơn ";
            String methodLabel = formatMethodLabel(snapshot.paymentMethod());
            String methodSuffix = methodLabel != null ? " qua " + methodLabel : "";
            String content = (snapshot.paidByName() != null && !snapshot.paidByName().isBlank())
                    ? (payerPart + code + " (" + amountText + ") của " + roomLabel + houseSuffix + methodSuffix + ".")
                    : ("Hóa đơn " + code + " (" + amountText + ") của " + roomLabel + houseSuffix
                        + " đã được xác nhận thanh toán thành công" + methodSuffix + ".");

            Set<Long> residentUserIds = resolveRoomResidentUserIds(snapshot.roomId(), snapshot.tenantId());
            for (Long userId : residentUserIds) {
                sendNotification(userId, title, content, "INVOICE_PAID");
            }
            if (roomInfo != null && roomInfo.ownerId() != null && !residentUserIds.contains(roomInfo.ownerId())) {
                String staffTitle = "Đã nhận thanh toán hóa đơn " + roomLabel + " (Tháng " + period + ")";
                sendNotification(roomInfo.ownerId(), staffTitle, content, "INVOICE_PAID");
            }
        } catch (Exception ex) {
            log.warn("Failed to dispatch invoice paid notifications for invoice {}: {}",
                    snapshot.id(), ex.getMessage());
        }
    }

    public int notifyInvoiceDueSync(Invoice invoice) {
        if (invoice == null || invoice.getRoomId() == null) {
            return 0;
        }
        return dispatchDueNotification(InvoiceSnapshot.from(invoice), "Thông báo hóa đơn tháng ");
    }

    private int dispatchDueNotification(InvoiceSnapshot snapshot, String titlePrefix) {
        RoomInfo roomInfo = fetchRoomInfo(snapshot.roomId());
        String roomLabel = formatRoomLabel(snapshot.roomId(), roomInfo);
        String houseSuffix = formatHouseSuffix(roomInfo);
        String period = formatPeriod(snapshot.month(), snapshot.year());
        String code = safeCode(snapshot.invoiceCode(), snapshot.id());
        String amountText = formatVnd(snapshot.totalAmount());
        String duePart = formatDueDateSuffix(snapshot.dueDate());

        String title = titlePrefix + period + " - " + roomLabel;
        String content = roomLabel + houseSuffix + " có hóa đơn " + code + " cần thanh toán "
                + amountText + duePart + ". Cả phòng vui lòng kiểm tra và thanh toán đúng hạn.";

        Set<Long> userIds = resolveRoomResidentUserIds(snapshot.roomId(), snapshot.tenantId());
        int sent = 0;
        for (Long userId : userIds) {
            if (sendNotification(userId, title, content, "INVOICE")) {
                sent += 1;
            }
        }
        return sent;
    }

    private Set<Long> resolveRoomResidentUserIds(Long roomId, Long invoiceTenantId) {
        Set<Long> tenantIds = new LinkedHashSet<>();
        if (invoiceTenantId != null) {
            tenantIds.add(invoiceTenantId);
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
                log.debug("Could not fetch contracts for room {} invoice notification: {}", roomId, ex.getMessage());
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
                log.debug("Could not fetch room members for room {} invoice notification: {}", roomId, ex.getMessage());
            }
        }

        Map<Long, Long> userIdByTenantId = fetchTenantsById();
        Set<Long> userIds = new LinkedHashSet<>();
        for (Long tenantId : tenantIds) {
            Long userId = userIdByTenantId.get(tenantId);
            if (userId != null) {
                userIds.add(userId);
            }
        }
        return userIds;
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
                Map<?, ?> houseResp = restTemplate.getForObject(roomServiceUrl + "/api/boarding-houses/" + houseId, Map.class);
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
            log.debug("Could not fetch room {} for invoice notification: {}", roomId, ex.getMessage());
            return null;
        }
    }

    public String resolveTenantNameByUserId(Long userId) {
        if (userId == null || tenantServiceUrl == null || tenantServiceUrl.isBlank()) {
            return null;
        }
        try {
            Map<?, ?> response = restTemplate.getForObject(tenantServiceUrl + "/api/tenants", Map.class);
            List<?> items = extractList(response == null ? null : response.get("data"));
            for (Object item : items) {
                Map<String, Object> row = extractMap(item);
                if (row == null) {
                    continue;
                }
                Long rowUserId = asLong(row.get("userId"));
                if (Objects.equals(userId, rowUserId)) {
                    String name = asString(row.get("fullName"));
                    if (name != null && !name.isBlank()) {
                        return name.trim();
                    }
                }
            }
        } catch (Exception ex) {
            log.debug("Could not resolve tenant name for userId {}: {}", userId, ex.getMessage());
        }
        return null;
    }

    private String formatMethodLabel(String method) {
        if (method == null || method.isBlank()) return null;
        return switch (method.trim().toUpperCase(Locale.ROOT)) {
            case "WALLET" -> "Số dư ví";
            case "VNPAY" -> "VNPay";
            case "MOMO" -> "MoMo";
            case "SEPAY", "BANK_TRANSFER" -> "Chuyển khoản (SePay)";
            case "CASH" -> "Tiền mặt";
            default -> method.trim();
        };
    }

    private Map<Long, Long> fetchTenantsById() {
        Map<Long, Long> map = new HashMap<>();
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
                if (id != null && userId != null) {
                    map.put(id, userId);
                }
            }
        } catch (Exception ex) {
            log.debug("Could not fetch tenants for invoice notification: {}", ex.getMessage());
        }
        return map;
    }

    private boolean sendNotification(Long userId, String title, String content, String type) {
        if (userId == null || notificationServiceUrl == null || notificationServiceUrl.isBlank()) {
            return false;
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
            return true;
        } catch (Exception ex) {
            log.warn("Failed to send {} notification to user {}: {}", type, userId, ex.getMessage());
            return false;
        }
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

    private String formatPeriod(Integer month, Integer year) {
        int m = month != null ? month : LocalDate.now().getMonthValue();
        int y = year != null ? year : LocalDate.now().getYear();
        return String.format("%02d/%d", m, y);
    }

    private String formatDueDateSuffix(LocalDate dueDate) {
        if (dueDate == null) {
            return "";
        }
        return " (hạn " + dueDate.format(DUE_DATE_FORMATTER) + ")";
    }

    private String formatVnd(BigDecimal amount) {
        BigDecimal safe = amount != null ? amount : BigDecimal.ZERO;
        NumberFormat fmt = NumberFormat.getNumberInstance(Locale.forLanguageTag("vi-VN"));
        return fmt.format(safe) + " đ";
    }

    private String safeCode(String code, Long id) {
        return (code != null && !code.isBlank()) ? code.trim() : ("#" + id);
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
