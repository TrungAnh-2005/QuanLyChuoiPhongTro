package com.rental.billing.controller;

import com.rental.billing.entity.Invoice;
import com.rental.billing.entity.InvoiceStatus;
import com.rental.billing.entity.SaasInvoice;
import com.rental.billing.exception.AppException;
import com.rental.billing.repository.InvoiceRepository;
import com.rental.billing.repository.SaasInvoiceRepository;
import com.rental.billing.service.InvoiceNotificationDispatcher;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

@Slf4j
@RestController
@RequestMapping("/api/invoices")
@RequiredArgsConstructor
public class InvoiceWorkflowController {

    private final InvoiceRepository invoiceRepository;
    private final SaasInvoiceRepository saasInvoiceRepository;
    private final RestTemplate restTemplate = new RestTemplate();

    @Autowired(required = false)
    private InvoiceNotificationDispatcher notificationDispatcher;

    @Value("${services.auth.url:http://127.0.0.1:8081}")
    private String authServiceUrl;

    @PutMapping("/{id}/meter-fees")
    @Transactional
    public Object meterFees(
            @PathVariable Long id,
            @RequestBody Map<String, BigDecimal> body,
            @RequestHeader("X-User-Roles") String roles
    ) {
        requireManager(roles);
        BigDecimal electricity = body.get("electricityFee");
        BigDecimal water = body.get("waterFee");

        if (electricity == null || water == null || electricity.signum() < 0 || water.signum() < 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Chi phí điện nước không hợp lệ");
        }

        Invoice invoice = invoiceRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy hóa đơn"));

        if (invoice.getStatus() == InvoiceStatus.PAID) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Hóa đơn đã thanh toán, không thể điều chỉnh chỉ số");
        }

        BigDecimal oldElectricity = invoice.getElectricityFee() != null ? invoice.getElectricityFee() : BigDecimal.ZERO;
        BigDecimal oldWater = invoice.getWaterFee() != null ? invoice.getWaterFee() : BigDecimal.ZERO;

        BigDecimal updatedTotal = invoice.getTotalAmount()
                .subtract(oldElectricity)
                .subtract(oldWater)
                .add(electricity)
                .add(water);

        invoice.setElectricityFee(electricity);
        invoice.setWaterFee(water);
        invoice.setTotalAmount(updatedTotal);
        invoiceRepository.save(invoice);

        if (notificationDispatcher != null) {
            runAfterCommit(() -> notificationDispatcher.notifyInvoiceUpdated(invoice, "điều chỉnh chỉ số điện nước"));
        }

        return Map.of("success", true, "data", id);
    }

    @PostMapping("/{id}/confirm-payment")
    @Transactional
    public Object confirmPayment(
            @PathVariable Long id,
            @RequestBody(required = false) Map<String, Object> body,
            @RequestHeader(value = "X-User-Id", required = false) String headerUserId,
            @RequestHeader(value = "X-User-Roles", required = false) String headerRoles
    ) {
        Invoice invoice = invoiceRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy hóa đơn"));

        boolean wasPaid = invoice.getStatus() == InvoiceStatus.PAID;
        invoice.setStatus(InvoiceStatus.PAID);
        if (invoice.getPaidAt() == null) {
            invoice.setPaidAt(LocalDateTime.now());
        }

        if (body != null) {
            Object rawMethod = body.get("paymentMethod");
            if (rawMethod != null && !String.valueOf(rawMethod).isBlank() && (invoice.getPaymentMethod() == null || invoice.getPaymentMethod().isBlank())) {
                invoice.setPaymentMethod(String.valueOf(rawMethod).trim());
            }
            Object rawTxn = body.get("transactionCode");
            if (rawTxn != null && !String.valueOf(rawTxn).isBlank() && (invoice.getTransactionCode() == null || invoice.getTransactionCode().isBlank())) {
                invoice.setTransactionCode(String.valueOf(rawTxn).trim());
            }
            Object rawPayerId = body.get("paidByUserId");
            if (rawPayerId != null && invoice.getPaidByUserId() == null) {
                try {
                    invoice.setPaidByUserId(Long.parseLong(String.valueOf(rawPayerId).trim()));
                } catch (NumberFormatException ignored) {
                }
            }
            Object rawPayerName = body.get("paidByName");
            if (rawPayerName != null && !String.valueOf(rawPayerName).isBlank() && (invoice.getPaidByName() == null || invoice.getPaidByName().isBlank())) {
                invoice.setPaidByName(String.valueOf(rawPayerName).trim());
            }
        }

        if (invoice.getPaidByUserId() == null && headerUserId != null && !headerUserId.isBlank()) {
            try {
                invoice.setPaidByUserId(Long.parseLong(headerUserId.trim()));
            } catch (NumberFormatException ignored) {
            }
        }
        if ((invoice.getPaidByName() == null || invoice.getPaidByName().isBlank()) && notificationDispatcher != null && invoice.getPaidByUserId() != null) {
            String resolved = notificationDispatcher.resolveTenantNameByUserId(invoice.getPaidByUserId());
            if (resolved != null && !resolved.isBlank()) {
                invoice.setPaidByName(resolved);
            }
        }
        if ((invoice.getPaidByName() == null || invoice.getPaidByName().isBlank())
                && headerRoles != null && (headerRoles.contains("ROLE_STAFF") || headerRoles.contains("ROLE_ADMIN"))) {
            invoice.setPaidByName("Quản lý thu tiền mặt");
        }

        invoiceRepository.save(invoice);

        if (!wasPaid && notificationDispatcher != null) {
            runAfterCommit(() -> notificationDispatcher.notifyInvoicePaid(invoice));
        }

        return Map.of("success", true, "data", id);
    }

    @PostMapping("/{id}/reopen")
    @Transactional
    public Object reopenForTesting(@PathVariable Long id) {
        Invoice invoice = invoiceRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy hóa đơn"));
        invoice.setStatus(InvoiceStatus.UNPAID);
        invoice.setPaidAt(null);
        invoice.setPaidByUserId(null);
        invoice.setPaidByName(null);
        invoice.setPaymentMethod(null);
        invoice.setTransactionCode(null);
        invoiceRepository.save(invoice);
        return Map.of("success", true, "data", id);
    }

    @PostMapping("/saas/{id}/confirm-payment")
    @Transactional
    public Object saas(
            @PathVariable Long id,
            @RequestBody Map<String, String> body,
            @RequestHeader("X-User-Roles") String roles
    ) {
        if (!roles.contains("ROLE_ADMIN")) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Quản trị viên cần đối soát thanh toán SaaS");
        }

        SaasInvoice saasInvoice = saasInvoiceRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy hóa đơn SaaS"));

        saasInvoice.setStatus("PAID");
        saasInvoice.setPaidAt(LocalDateTime.now());
        saasInvoice.setPaymentMethod(body.getOrDefault("paymentMethod", "CASH"));
        saasInvoiceRepository.save(saasInvoice);
        saasInvoiceRepository.deleteOtherUnpaid(saasInvoice.getLandlordId(), saasInvoice.getId());

        return Map.of("success", true, "data", id);
    }

    @PostMapping("/{id}/maintenance-fee")
    @Transactional
    public Object fee(
            @PathVariable Long id,
            @RequestBody Map<String, BigDecimal> body,
            @RequestHeader("X-User-Roles") String roles
    ) {
        requireManager(roles);
        BigDecimal fee = body.get("amount");
        if (fee == null || fee.signum() < 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Số tiền phí bảo trì không hợp lệ");
        }

        Invoice invoice = invoiceRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy hóa đơn"));

        if (invoice.getStatus() == InvoiceStatus.PAID) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Hóa đơn đã thanh toán, không thể cộng thêm phí");
        }

        BigDecimal currentOtherFee = invoice.getOtherFee() != null ? invoice.getOtherFee() : BigDecimal.ZERO;
        invoice.setOtherFee(currentOtherFee.add(fee));
        invoice.setTotalAmount(invoice.getTotalAmount().add(fee));
        invoiceRepository.save(invoice);

        if (notificationDispatcher != null) {
            runAfterCommit(() -> notificationDispatcher.notifyInvoiceUpdated(invoice, "cộng phí sửa chữa"));
        }

        return Map.of("success", true, "data", id);
    }

    public record SaasInvoiceRequest(
            String code,
            Long landlordId,
            String packageName,
            String packageCode,
            String billingCycle,
            String period,
            BigDecimal amount,
            String status,
            LocalDate dueDate,
            LocalDateTime paidAt,
            String paymentMethod,
            String vatNumber,
            String landlordTaxCode
    ) {}

    @GetMapping("/saas")
    public Map<String, Object> listSaasInvoices() {
        return Map.of("success", true, "data", saasInvoiceRepository.findAll(Sort.by(Sort.Direction.DESC, "id")));
    }

    @PostMapping("/saas")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Map<String, Object> createSaasInvoice(
            @RequestBody SaasInvoiceRequest req,
            @RequestHeader("X-User-Roles") String roles
    ) {
        requireManager(roles);
        if (req.code() == null || req.landlordId() == null || req.packageName() == null
                || req.packageCode() == null || req.billingCycle() == null || req.amount() == null) {
            throw new AppException("Thiếu thông tin bắt buộc của hóa đơn SaaS", HttpStatus.BAD_REQUEST, "INVALID_SAAS_INVOICE");
        }

        String requestedPkg = req.packageCode().trim().toUpperCase();
        SaasInvoice existingUnpaid = saasInvoiceRepository.findByLandlordId(req.landlordId()).stream()
                .filter(inv -> !"PAID".equalsIgnoreCase(inv.getStatus()))
                .findFirst()
                .orElse(null);
        if (existingUnpaid != null) {
            throw new AppException(
                    "Bạn đang có hóa đơn gói SaaS chưa thanh toán (" + existingUnpaid.getCode() + " - "
                            + existingUnpaid.getPackageName() + "). Vui lòng thanh toán hoặc hủy hóa đơn cũ trước khi tạo hóa đơn mới.",
                    HttpStatus.CONFLICT,
                    "UNPAID_SAAS_INVOICE_EXISTS"
            );
        }

        try {
            @SuppressWarnings("unchecked")
            Map<String, Object> pkgInfo = restTemplate.getForObject(
                    authServiceUrl + "/internal/accounts/" + req.landlordId() + "/package",
                    Map.class
            );
            String currentPkg = pkgInfo != null && pkgInfo.get("packageCode") != null
                    ? String.valueOf(pkgInfo.get("packageCode")).trim().toUpperCase()
                    : "";
            if (Set.of("BASIC", "PRO", "ENTERPRISE").contains(currentPkg) && currentPkg.equals(requestedPkg)) {
                throw new AppException(
                        "Tài khoản của bạn hiện đang sử dụng gói " + currentPkg + ", không cần tạo thêm hóa đơn mới cho cùng gói này.",
                        HttpStatus.CONFLICT,
                        "SAME_ACTIVE_PACKAGE"
                );
            }
        } catch (AppException ex) {
            throw ex;
        } catch (Exception ex) {
            log.warn("Could not verify active package for landlord {}: {}", req.landlordId(), ex.getMessage());
        }

        SaasInvoice saved = saasInvoiceRepository.save(SaasInvoice.builder()
                .code(req.code())
                .landlordId(req.landlordId())
                .packageName(req.packageName())
                .packageCode(requestedPkg)
                .billingCycle(req.billingCycle())
                .period(req.period())
                .amount(req.amount())
                .status(req.status() != null ? req.status() : "UNPAID")
                .dueDate(req.dueDate())
                .paidAt(req.paidAt())
                .paymentMethod(req.paymentMethod())
                .vatNumber(req.vatNumber())
                .landlordTaxCode(req.landlordTaxCode())
                .build());
        return Map.of("success", true, "data", saved);
    }

    @DeleteMapping("/saas/{id}")
    @Transactional
    public Map<String, Object> cancelSaasInvoice(
            @PathVariable Long id,
            @RequestHeader("X-User-Roles") String roles
    ) {
        requireManager(roles);
        SaasInvoice inv = saasInvoiceRepository.findById(id)
                .orElseThrow(() -> new AppException("Không tìm thấy hóa đơn SaaS", HttpStatus.NOT_FOUND, "NOT_FOUND"));
        if ("PAID".equalsIgnoreCase(inv.getStatus())) {
            throw new AppException("Không thể hủy hóa đơn SaaS đã thanh toán", HttpStatus.CONFLICT, "ALREADY_PAID");
        }
        saasInvoiceRepository.delete(inv);
        return Map.of("success", true, "data", id);
    }

    @PostMapping("/notify-unpaid")
    @Transactional(readOnly = true)
    public Map<String, Object> notifyUnpaidInvoices(
            @RequestBody(required = false) Map<String, List<Long>> body,
            @RequestHeader(value = "X-User-Roles", defaultValue = "") String roles
    ) {
        requireManager(roles);
        List<Long> requestedIds = body != null ? body.get("invoiceIds") : null;
        List<Invoice> candidates = (requestedIds != null && !requestedIds.isEmpty())
                ? invoiceRepository.findAllById(requestedIds)
                : invoiceRepository.findAll();

        int notifiedInvoices = 0;
        int totalRecipients = 0;
        for (Invoice inv : candidates) {
            if (inv.getStatus() == InvoiceStatus.PAID) {
                continue;
            }
            notifiedInvoices += 1;
            if (notificationDispatcher != null) {
                totalRecipients += notificationDispatcher.notifyInvoiceDueSync(inv);
            }
        }
        return Map.of(
                "success", true,
                "data", Map.of("invoiceCount", notifiedInvoices, "recipientCount", totalRecipients)
        );
    }

    public record ReconcileMeterDisputeRequest(
            Long roomId,
            Integer month,
            Integer year,
            String meterType,
            BigDecimal newFee,
            Long disputeId
    ) {}

    @PostMapping("/reconcile-meter-dispute")
    @Transactional
    public Map<String, Object> reconcileMeterDispute(
            @RequestBody ReconcileMeterDisputeRequest req,
            @RequestHeader(value = "X-User-Roles", defaultValue = "") String roles
    ) {
        requireManager(roles);
        if (req.roomId() == null || req.month() == null || req.year() == null
                || req.meterType() == null || req.newFee() == null || req.newFee().signum() < 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Thông tin đối soát hóa đơn không hợp lệ");
        }

        Invoice invoice = invoiceRepository.findByRoomId(req.roomId()).stream()
                .filter(i -> Objects.equals(i.getMonth(), req.month())
                        && Objects.equals(i.getYear(), req.year())
                        && i.getStatus() != InvoiceStatus.CANCELLED)
                .max(Comparator.comparing(Invoice::getId))
                .orElse(null);

        if (invoice == null) {
            return Map.of("success", true, "data", Map.of(
                    "invoiceFound", false,
                    "refundAmount", BigDecimal.ZERO
            ));
        }

        boolean isElectricity = "ELECTRICITY".equalsIgnoreCase(req.meterType().trim());
        BigDecimal oldFee = isElectricity
                ? (invoice.getElectricityFee() != null ? invoice.getElectricityFee() : BigDecimal.ZERO)
                : (invoice.getWaterFee() != null ? invoice.getWaterFee() : BigDecimal.ZERO);
        BigDecimal newFee = req.newFee();
        BigDecimal oldTotal = invoice.getTotalAmount() != null ? invoice.getTotalAmount() : BigDecimal.ZERO;
        BigDecimal updatedTotal = oldTotal.subtract(oldFee).add(newFee);
        if (updatedTotal.signum() < 0) {
            updatedTotal = BigDecimal.ZERO;
        }

        if (isElectricity) {
            invoice.setElectricityFee(newFee);
        } else {
            invoice.setWaterFee(newFee);
        }
        invoice.setTotalAmount(updatedTotal);
        invoiceRepository.save(invoice);

        BigDecimal diff = oldFee.subtract(newFee);
        boolean alreadyPaid = invoice.getStatus() == InvoiceStatus.PAID;
        BigDecimal refundAmount = (alreadyPaid && diff.signum() > 0) ? diff : BigDecimal.ZERO;

        Map<String, Object> payload = new HashMap<>();
        payload.put("invoiceFound", true);
        payload.put("invoiceId", invoice.getId());
        payload.put("invoiceCode", invoice.getInvoiceCode());
        payload.put("invoiceStatus", invoice.getStatus() != null ? invoice.getStatus().name() : null);
        payload.put("tenantId", invoice.getTenantId());
        payload.put("paidByUserId", invoice.getPaidByUserId());
        payload.put("paidByName", invoice.getPaidByName());
        payload.put("oldFee", oldFee);
        payload.put("newFee", newFee);
        payload.put("oldTotal", oldTotal);
        payload.put("newTotal", updatedTotal);
        payload.put("refundAmount", refundAmount);
        return Map.of("success", true, "data", payload);
    }

    private void runAfterCommit(Runnable action) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    action.run();
                }
            });
        } else {
            action.run();
        }
    }

    private void requireManager(String roles) {
        if (roles == null || (!roles.contains("ROLE_ADMIN") && !roles.contains("ROLE_STAFF"))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        }
    }
}
