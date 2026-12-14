package com.rental.payment.controller;

import com.rental.payment.dto.VNPayPaymentRequest;
import com.rental.payment.dto.VNPayPaymentResponse;
import com.rental.payment.service.VNPayService;
import com.rental.payment.wallet.TenantWalletService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/payments/vnpay")
@RequiredArgsConstructor
public class VNPayController {

    private final VNPayService vnPayService;
    private final com.rental.payment.service.VerifiedPaymentRecorder recorder;
    private final com.rental.payment.service.DepositConfirmationService depositConfirmationService;
    private final TenantWalletService tenantWalletService;

    @PostMapping("/create-url")
    public ResponseEntity<VNPayPaymentResponse> createPaymentUrl(
            @Valid @RequestBody VNPayPaymentRequest request,
            HttpServletRequest servletRequest) {
        String clientIp = servletRequest.getRemoteAddr();
        return ResponseEntity.ok(vnPayService.createPaymentUrl(request, clientIp));
    }

    @GetMapping("/verify")
    public ResponseEntity<Map<String, Object>> verifyPayment(
            @RequestParam Map<String, String> allParams,
            @RequestHeader(value = "X-User-Id", required = false) String userIdHeader) {
        boolean valid = vnPayService.verifyPayment(allParams);
        String responseCode = allParams.get("vnp_ResponseCode");
        boolean isSuccess = valid && "00".equals(responseCode);

        String rawOrderInfo = allParams.getOrDefault("vnp_OrderInfo", "");
        String orderInfoUpper = rawOrderInfo.toUpperCase(java.util.Locale.ROOT);
        String invoiceType = TenantWalletService.isWalletOrderInfo(rawOrderInfo)
                ? "WALLET"
                : (orderInfoUpper.contains("DEPOSIT") || orderInfoUpper.contains("DATCOC"))
                    ? "DEPOSIT"
                    : (orderInfoUpper.contains("SAAS") || orderInfoUpper.contains("HD-SAAS"))
                        ? "SAAS"
                        : "ROOM";

        if (isSuccess) {
            java.math.BigDecimal amount = new java.math.BigDecimal(allParams.get("vnp_Amount")).divide(java.math.BigDecimal.valueOf(100));
            String txCode = "VNPAY-" + allParams.get("vnp_TransactionNo");
            if ("WALLET".equals(invoiceType)) {
                TenantWalletService.extractReference(rawOrderInfo)
                        .ifPresent(ref -> tenantWalletService.confirmOnlineTopUp(ref, amount.longValue(), txCode));
            } else {
                Long refId = Long.valueOf(allParams.get("vnp_TxnRef").split("_")[0]);
                Long payerUserId = null;
                try {
                    if (userIdHeader != null && !userIdHeader.isBlank()) payerUserId = Long.parseLong(userIdHeader.trim());
                } catch (NumberFormatException ignored) {}
                String payerName = tenantWalletService != null ? tenantWalletService.resolvePayerName(payerUserId) : null;
                recorder.record(refId, amount, txCode, com.rental.payment.entity.PaymentMethod.VNPAY, invoiceType, payerName);
                if ("DEPOSIT".equals(invoiceType)) {
                    depositConfirmationService.confirmOnlineDeposit(refId, amount, txCode);
                }
            }
        }
        String successMessage = "WALLET".equals(invoiceType)
                ? "Nạp tiền vào tài khoản qua VNPay thành công!"
                : "Giao dịch VNPay thành công";
        return ResponseEntity.ok(Map.of(
                "success", isSuccess,
                "verifiedChecksum", valid,
                "invoiceType", invoiceType,
                "responseCode", responseCode != null ? responseCode : "99",
                "message", isSuccess ? successMessage : "Giao dịch không thành công hoặc chữ ký không hợp lệ"
        ));
    }
}
