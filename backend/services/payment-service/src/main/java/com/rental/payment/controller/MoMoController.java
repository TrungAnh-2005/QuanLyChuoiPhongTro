package com.rental.payment.controller;

import com.rental.payment.dto.MoMoPaymentRequest;
import com.rental.payment.dto.MoMoPaymentResponse;
import com.rental.payment.service.MoMoService;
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

    @PostMapping("/create-url")
    public ResponseEntity<MoMoPaymentResponse> createPaymentUrl(@Valid @RequestBody MoMoPaymentRequest request) {
        return ResponseEntity.ok(moMoService.createPaymentUrl(request));
    }

    @GetMapping("/verify")
    public ResponseEntity<Map<String, Object>> verifyPayment(@RequestParam Map<String, String> allParams) {
        boolean valid = moMoService.verifyPayment(allParams);
        String resultCode = allParams.get("resultCode");
        boolean isSuccess = valid;

        String orderInfoUpper = allParams.getOrDefault("orderInfo", "").toUpperCase(java.util.Locale.ROOT);
        String invoiceType = (orderInfoUpper.contains("DEPOSIT") || orderInfoUpper.contains("DATCOC"))
                ? "DEPOSIT"
                : (orderInfoUpper.contains("SAAS") || orderInfoUpper.contains("HD-SAAS"))
                    ? "SAAS"
                    : "ROOM";

        if (isSuccess) {
            Long refId = Long.valueOf(allParams.get("orderId").split("_")[1]);
            java.math.BigDecimal amount = new java.math.BigDecimal(allParams.get("amount"));
            String txCode = "MOMO-" + allParams.get("transId");
            recorder.record(refId, amount, txCode, com.rental.payment.entity.PaymentMethod.MOMO, invoiceType);
            if ("DEPOSIT".equals(invoiceType)) {
                depositConfirmationService.confirmOnlineDeposit(refId, amount, txCode);
            }
        }
        return ResponseEntity.ok(Map.of(
                "success", isSuccess,
                "invoiceType", invoiceType,
                "resultCode", resultCode != null ? resultCode : "99",
                "message", isSuccess ? "Giao dịch MoMo thành công" : "Giao dịch MoMo thất bại"
        ));
    }
}
