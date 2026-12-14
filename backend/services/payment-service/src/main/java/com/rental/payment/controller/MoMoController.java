package com.rental.payment.controller;

import com.rental.payment.dto.MoMoPaymentRequest;
import com.rental.payment.dto.MoMoPaymentResponse;
import com.rental.payment.service.MoMoService;
import com.rental.payment.wallet.TenantWalletService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/payments/momo")
@RequiredArgsConstructor
public class MoMoController {

    private final MoMoService moMoService;
    private final com.rental.payment.service.VerifiedPaymentRecorder recorder;
    private final com.rental.payment.service.DepositConfirmationService depositConfirmationService;
    private final TenantWalletService tenantWalletService;

    @PostMapping("/create-url")
    public ResponseEntity<MoMoPaymentResponse> createPaymentUrl(@Valid @RequestBody MoMoPaymentRequest request) {
        return ResponseEntity.ok(moMoService.createPaymentUrl(request));
    }

    @GetMapping("/verify")
    public ResponseEntity<Map<String, Object>> verifyPayment(
            @RequestParam Map<String, String> allParams,
            @RequestHeader(value = "X-User-Id", required = false) String userIdHeader) {
        boolean valid = moMoService.verifyPayment(allParams);
        String resultCode = allParams.get("resultCode");
        boolean isSuccess = valid;

        String rawOrderInfo = allParams.getOrDefault("orderInfo", "");
        String orderInfoUpper = rawOrderInfo.toUpperCase(java.util.Locale.ROOT);
        String invoiceType = TenantWalletService.isWalletOrderInfo(rawOrderInfo)
                ? "WALLET"
                : (orderInfoUpper.contains("DEPOSIT") || orderInfoUpper.contains("DATCOC"))
                    ? "DEPOSIT"
                    : (orderInfoUpper.contains("SAAS") || orderInfoUpper.contains("HD-SAAS"))
                        ? "SAAS"
                        : "ROOM";

        if (isSuccess) {
            java.math.BigDecimal amount = new java.math.BigDecimal(allParams.get("amount"));
            String txCode = "MOMO-" + allParams.get("transId");
            if ("WALLET".equals(invoiceType)) {
                TenantWalletService.extractReference(rawOrderInfo)
                        .ifPresent(ref -> tenantWalletService.confirmOnlineTopUp(ref, amount.longValue(), txCode));
            } else {
                Long refId = Long.valueOf(allParams.get("orderId").split("_")[1]);
                Long payerUserId = null;
                try {
                    if (userIdHeader != null && !userIdHeader.isBlank()) payerUserId = Long.parseLong(userIdHeader.trim());
                } catch (NumberFormatException ignored) {}
                String payerName = tenantWalletService != null ? tenantWalletService.resolvePayerName(payerUserId) : null;
                recorder.record(refId, amount, txCode, com.rental.payment.entity.PaymentMethod.MOMO, invoiceType, payerName);
                if ("DEPOSIT".equals(invoiceType)) {
                    depositConfirmationService.confirmOnlineDeposit(refId, amount, txCode);
                }
            }
        }
        String successMessage = "WALLET".equals(invoiceType)
                ? "Nạp tiền vào tài khoản qua MoMo thành công!"
                : "Giao dịch MoMo thành công";
        return ResponseEntity.ok(Map.of(
                "success", isSuccess,
                "invoiceType", invoiceType,
                "resultCode", resultCode != null ? resultCode : "99",
                "message", isSuccess ? successMessage : "Giao dịch MoMo thất bại"
        ));
    }
}
