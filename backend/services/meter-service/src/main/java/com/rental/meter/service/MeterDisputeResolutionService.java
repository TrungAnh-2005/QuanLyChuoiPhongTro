package com.rental.meter.service;

import com.rental.meter.entity.MeterDispute;
import com.rental.meter.entity.MeterReading;
import com.rental.meter.entity.MeterType;
import com.rental.meter.repository.MeterReadingRepository;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.NumberFormat;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;

@Service
@Slf4j
public class MeterDisputeResolutionService {

    private final MeterReadingRepository meterReadingRepository;
    private final RestTemplate restTemplate;

    @Value("${services.billing.url:http://127.0.0.1:8086}")
    private String billingServiceUrl = "http://127.0.0.1:8086";

    @Value("${services.payment.url:http://127.0.0.1:8087}")
    private String paymentServiceUrl = "http://127.0.0.1:8087";

    @Value("${services.tenant.url:http://127.0.0.1:8083}")
    private String tenantServiceUrl = "http://127.0.0.1:8083";

    @Autowired
    public MeterDisputeResolutionService(MeterReadingRepository meterReadingRepository) {
        this.meterReadingRepository = meterReadingRepository;
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(5000);
        factory.setReadTimeout(15000);
        this.restTemplate = new RestTemplate(factory);
    }

    MeterDisputeResolutionService(MeterReadingRepository meterReadingRepository, RestTemplate restTemplate) {
        this.meterReadingRepository = meterReadingRepository;
        this.restTemplate = restTemplate;
    }

    public record ResolutionOutcome(
            BigDecimal adjustedReading,
            BigDecimal refundAmount,
            String refundReference,
            String summaryNote
    ) {}

    public ResolutionOutcome applyResolution(MeterDispute dispute, BigDecimal requestedReading) {
        BigDecimal targetReading = requestedReading != null ? requestedReading : dispute.getReportedReading();
        if (targetReading == null || dispute.getRoomId() == null
                || dispute.getRecordedPeriod() == null || dispute.getRecordedPeriod().isBlank()
                || dispute.getMeterType() == null || dispute.getMeterType().isBlank()) {
            return new ResolutionOutcome(targetReading, BigDecimal.ZERO, null, null);
        }

        YearMonth period;
        try {
            period = YearMonth.parse(dispute.getRecordedPeriod().trim());
        } catch (DateTimeParseException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Kỳ ghi nhận không hợp lệ: " + dispute.getRecordedPeriod());
        }

        MeterType type;
        try {
            type = MeterType.valueOf(dispute.getMeterType().trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Loại công tơ không hợp lệ: " + dispute.getMeterType());
        }

        List<MeterReading> periodReadings = meterReadingRepository.findByRoomIdOrderByReadingDateDesc(dispute.getRoomId()).stream()
                .filter(r -> r.getReadingDate() != null
                        && YearMonth.from(r.getReadingDate()).equals(period))
                .toList();
        MeterReading reading = periodReadings.stream()
                .filter(r -> r.getMeterType() == type)
                .findFirst()
                .orElse(null);

        if (reading == null) {
            return new ResolutionOutcome(targetReading, BigDecimal.ZERO, null,
                    "Chưa có bản ghi chỉ số kỳ " + dispute.getRecordedPeriod() + " để điều chỉnh tự động.");
        }

        double oldRecordedReading = reading.getNewReading() != null ? reading.getNewReading() : 0.0;
        double oldBaseReading = reading.getOldReading() != null ? reading.getOldReading() : 0.0;
        if (targetReading.doubleValue() < oldBaseReading) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Chỉ số điều chỉnh (" + formatDecimal(targetReading) + ") không được nhỏ hơn chỉ số cũ ("
                            + formatDecimal(BigDecimal.valueOf(oldBaseReading)) + ")");
        }

        double newUsage = BigDecimal.valueOf(targetReading.doubleValue() - oldBaseReading)
                .setScale(2, RoundingMode.HALF_UP)
                .doubleValue();
        BigDecimal unitPrice = reading.getUnitPrice() != null ? reading.getUnitPrice() : BigDecimal.ZERO;
        BigDecimal newFee = BigDecimal.valueOf(newUsage).multiply(unitPrice).setScale(2, RoundingMode.HALF_UP);

        reading.setNewReading(targetReading.doubleValue());
        reading.setUsageAmount(newUsage);
        reading.setFee(newFee);

        LocalDateTime confirmedNow = LocalDateTime.now();
        for (MeterReading periodReading : periodReadings) {
            periodReading.setConfirmationStatus("CONFIRMED");
            if (periodReading.getConfirmedAt() == null) {
                periodReading.setConfirmedAt(confirmedNow);
            }
            if (periodReading.getConfirmedByTenantId() == null && dispute.getTenantId() != null) {
                periodReading.setConfirmedByTenantId(dispute.getTenantId());
            }
        }
        meterReadingRepository.saveAll(periodReadings);

        Map<String, Object> invoiceData = reconcileInvoice(
                dispute.getRoomId(), period.getMonthValue(), period.getYear(), type.name(), newFee, dispute.getId());

        boolean invoiceFound = Boolean.TRUE.equals(invoiceData.get("invoiceFound"));
        String invoiceCode = asString(invoiceData.get("invoiceCode"));
        BigDecimal newTotal = asBigDecimal(invoiceData.get("newTotal"));
        BigDecimal refundAmount = asBigDecimal(invoiceData.get("refundAmount"));
        if (refundAmount == null) {
            refundAmount = BigDecimal.ZERO;
        }

        String refundReference = null;
        if (refundAmount.signum() > 0) {
            Long targetUserId = asLong(invoiceData.get("paidByUserId"));
            if (targetUserId == null) {
                targetUserId = resolveUserIdForTenant(dispute.getTenantId());
            }
            if (targetUserId == null) {
                targetUserId = resolveUserIdForTenant(asLong(invoiceData.get("tenantId")));
            }
            if (targetUserId == null) {
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                        "Không xác định được tài khoản Ví Cư Dân để hoàn tiền chênh lệch.");
            }
            String ref = "REF-KN" + dispute.getId();
            refundReference = creditWalletRefund(targetUserId, refundAmount, ref, invoiceCode);
        }

        String meterLabel = type == MeterType.ELECTRICITY ? "điện" : "nước";
        StringBuilder summary = new StringBuilder();
        summary.append("Đã cập nhật chỉ số ").append(meterLabel)
                .append(" từ ").append(formatDecimal(BigDecimal.valueOf(oldRecordedReading)))
                .append(" → ").append(formatDecimal(targetReading))
                .append(" (tiêu thụ ").append(formatDecimal(BigDecimal.valueOf(newUsage))).append(")");
        if (invoiceFound) {
            summary.append("; hóa đơn ").append(invoiceCode != null ? invoiceCode : "")
                    .append(" cập nhật còn ").append(formatVnd(newTotal));
        }
        if (refundAmount.signum() > 0) {
            summary.append("; đã hoàn ").append(formatVnd(refundAmount))
                    .append(" vào Ví Cư Dân (mã ").append(refundReference).append(")");
        }
        summary.append(".");

        return new ResolutionOutcome(targetReading, refundAmount, refundReference, summary.toString());
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> reconcileInvoice(Long roomId, int month, int year, String meterType,
                                                 BigDecimal newFee, Long disputeId) {
        try {
            HttpHeaders headers = new HttpHeaders();
            headers.setContentType(MediaType.APPLICATION_JSON);
            headers.set("X-User-Roles", "ROLE_ADMIN");
            Map<String, Object> body = new java.util.HashMap<>();
            body.put("roomId", roomId);
            body.put("month", month);
            body.put("year", year);
            body.put("meterType", meterType);
            body.put("newFee", newFee);
            if (disputeId != null) {
                body.put("disputeId", disputeId);
            }
            Map<?, ?> res = restTemplate.postForObject(
                    billingServiceUrl + "/api/invoices/reconcile-meter-dispute",
                    new HttpEntity<>(body, headers),
                    Map.class
            );
            Object data = res != null ? res.get("data") : null;
            return data instanceof Map<?, ?> map ? (Map<String, Object>) map : Map.of();
        } catch (Exception ex) {
            log.warn("Failed to reconcile invoice for room {} dispute {}: {}", roomId, disputeId, ex.getMessage());
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                    "Không thể cập nhật lại hóa đơn phòng: " + ex.getMessage(), ex);
        }
    }

    private String creditWalletRefund(Long userId, BigDecimal amount, String reference, String invoiceCode) {
        try {
            HttpHeaders headers = new HttpHeaders();
            headers.setContentType(MediaType.APPLICATION_JSON);
            headers.set("X-User-Roles", "ROLE_ADMIN");
            Map<String, Object> body = new java.util.HashMap<>();
            body.put("userId", userId);
            body.put("amount", amount.setScale(0, RoundingMode.HALF_UP));
            body.put("reference", reference);
            if (invoiceCode != null) {
                body.put("invoiceCode", invoiceCode);
            }
            Map<?, ?> res = restTemplate.postForObject(
                    paymentServiceUrl + "/api/payments/wallet/refund",
                    new HttpEntity<>(body, headers),
                    Map.class
            );
            if (res != null && res.get("reference") != null) {
                return String.valueOf(res.get("reference"));
            }
            return reference;
        } catch (Exception ex) {
            log.warn("Failed to refund {} to wallet user {}: {}", amount, userId, ex.getMessage());
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                    "Không thể hoàn tiền chênh lệch vào Ví Cư Dân: " + ex.getMessage(), ex);
        }
    }

    private Long resolveUserIdForTenant(Long tenantId) {
        if (tenantId == null || tenantServiceUrl == null || tenantServiceUrl.isBlank()) {
            return null;
        }
        try {
            Map<?, ?> response = restTemplate.getForObject(tenantServiceUrl + "/api/tenants", Map.class);
            Object raw = response != null ? response.get("data") : null;
            if (raw instanceof List<?> items) {
                for (Object item : items) {
                    if (item instanceof Map<?, ?> row && Objects.equals(tenantId, asLong(row.get("id")))) {
                        return asLong(row.get("userId"));
                    }
                }
            }
        } catch (Exception ex) {
            log.debug("Could not resolve userId for tenant {}: {}", tenantId, ex.getMessage());
        }
        return null;
    }

    private String formatDecimal(BigDecimal value) {
        if (value == null) return "0";
        BigDecimal normalized = value.stripTrailingZeros();
        if (normalized.scale() < 0) normalized = normalized.setScale(0);
        return normalized.toPlainString();
    }

    private String formatVnd(BigDecimal amount) {
        BigDecimal safe = amount != null ? amount : BigDecimal.ZERO;
        NumberFormat fmt = NumberFormat.getNumberInstance(Locale.forLanguageTag("vi-VN"));
        return fmt.format(safe) + " đ";
    }

    private BigDecimal asBigDecimal(Object val) {
        if (val == null) return null;
        if (val instanceof BigDecimal bd) return bd;
        if (val instanceof Number n) return BigDecimal.valueOf(n.doubleValue());
        try {
            return new BigDecimal(String.valueOf(val));
        } catch (NumberFormatException ex) {
            return null;
        }
    }

    private Long asLong(Object value) {
        if (value instanceof Number number) return number.longValue();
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
