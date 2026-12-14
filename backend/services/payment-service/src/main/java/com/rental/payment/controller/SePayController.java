package com.rental.payment.controller;
import com.netflix.discovery.EurekaClient;
import com.rental.payment.service.VerifiedPaymentRecorder;
import com.rental.payment.entity.PaymentMethod;
import com.rental.payment.wallet.TenantWalletService;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;
import java.math.BigDecimal;
import java.util.*;
@RestController @RequestMapping("/api/payments/sepay") @RequiredArgsConstructor
public class SePayController {
    @Value("${SEPAY_API_KEY:}") private String apiKey;
    @Value("${SEPAY_WALLET_API_TOKEN:}") private String walletApiToken;
    @Value("${SEPAY_WALLET_BANK_ACCOUNT_ID:}") private String bankAccountId;
    private final EurekaClient discovery;
    private final VerifiedPaymentRecorder recorder;
    private final com.rental.payment.service.DepositConfirmationService depositConfirmationService;
    @Autowired(required = false)
    private TenantWalletService tenantWalletService;
    private final RestClient http = RestClient.builder().baseUrl("https://userapi.sepay.vn").build();

    private String resolveToken() {
        String token = (apiKey != null && !apiKey.isBlank()) ? apiKey.trim()
                : (walletApiToken != null ? walletApiToken.trim() : "");
        if (token.isBlank()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Chưa cấu hình SEPAY_API_KEY hoặc SEPAY_WALLET_API_TOKEN ở backend");
        }
        return token;
    }

    @GetMapping("/accounts") public Object accounts(@RequestHeader("X-User-Roles") String roles) {
        if(!roles.contains("ROLE_ADMIN")) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        String token = resolveToken();
        return http.get().uri("/v2/bank-accounts").header("Authorization","Bearer "+token).retrieve().body(Map.class);
    }

    @GetMapping("/check") @SuppressWarnings("unchecked")
    public Object check(
            @RequestParam Long invoiceId,
            @RequestParam(required = false, defaultValue = "ROOM") String invoiceType,
            @RequestHeader(value = "X-User-Id", required = false) String userIdHeader) {
        String token = resolveToken();
        boolean isDeposit = "DEPOSIT".equalsIgnoreCase(invoiceType);
        final String code;
        final BigDecimal amount;
        if (isDeposit) {
            Map<String, Object> req = depositConfirmationService.getDepositRequest(invoiceId);
            code = ("DATCOC" + invoiceId).toUpperCase(Locale.ROOT);
            BigDecimal required = new BigDecimal(Objects.toString(req.get("requiredDepositAmount"), "0"));
            BigDecimal paidSoFar = new BigDecimal(Objects.toString(req.get("paidDepositAmount"), "0"));
            amount = required.subtract(paidSoFar).max(BigDecimal.ZERO);
            if (amount.signum() <= 0) {
                return Map.of("success", true, "matched", false);
            }
        } else {
            String billing = discovery.getNextServerFromEureka("BILLING-SERVICE",false).getHomePageUrl();
            Map<String,Object> response = RestClient.create().get().uri(billing+"api/invoices/"+invoiceId).retrieve().body(Map.class);
            Map<String,Object> invoice = (Map<String,Object>)response.get("data");
            code = invoice.get("invoiceCode").toString().replaceAll("[^A-Za-z0-9]","").toUpperCase(Locale.ROOT);
            amount = new BigDecimal(invoice.get("totalAmount").toString());
        }
        Map<String,Object> result = http.get().uri(uri -> {
            var builder = uri.path("/v2/transactions")
                    .queryParam("q", code)
                    .queryParam("transfer_type", "in")
                    .queryParam("per_page", 100);
            if (bankAccountId != null && !bankAccountId.isBlank()) {
                builder.queryParam("bank_account_id", bankAccountId.trim());
            }
            return builder.build();
        }).header("Authorization","Bearer "+token).retrieve().body(Map.class);
        List<Map<String,Object>> transactions = result != null && result.get("data") instanceof List<?> list
                ? (List<Map<String,Object>>) list : List.of();
        for (Map<String,Object> tx : transactions) {
            String content=Objects.toString(tx.get("transaction_content"),"").replaceAll("[^A-Za-z0-9]","").toUpperCase(Locale.ROOT);
            BigDecimal paid=new BigDecimal(Objects.toString(tx.get("amount_in"),"0"));
            if(content.contains(code) && paid.compareTo(amount)>=0) {
                String txCode = "SEPAY-" + tx.get("id");
                Long payerUserId = null;
                try {
                    if (userIdHeader != null && !userIdHeader.isBlank()) payerUserId = Long.parseLong(userIdHeader.trim());
                } catch (NumberFormatException ignored) {}
                String payerName = tenantWalletService != null ? tenantWalletService.resolvePayerName(payerUserId) : null;
                recorder.record(invoiceId, amount, txCode, PaymentMethod.BANK_TRANSFER, isDeposit ? "DEPOSIT" : "ROOM", payerName);
                if (isDeposit) {
                    depositConfirmationService.confirmOnlineDeposit(invoiceId, amount, txCode);
                }
                return Map.of("success",true,"transaction",tx);
            }
        }
        return Map.of("success",true,"matched",false);
    }
}
