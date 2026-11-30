package com.rental.payment.wallet;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Pattern;

@Component
class WalletSePayClient {
    private static final Pattern REFERENCE = Pattern.compile("(?<![A-Z0-9])NAP[A-F0-9]{20}(?![A-Z0-9])",
            Pattern.CASE_INSENSITIVE);
    private final RestClient http;
    private final String token;
    private final String bank;
    private final String accountNumber;
    private final UUID bankAccountId;

    WalletSePayClient(@Value("${SEPAY_WALLET_API_TOKEN:}") String token,
                      @Value("${SEPAY_WALLET_BANK:}") String bank,
                      @Value("${SEPAY_WALLET_ACCOUNT_NUMBER:}") String accountNumber,
                      @Value("${SEPAY_WALLET_BANK_ACCOUNT_ID:}") String bankAccountId) {
        this.token = token.trim();
        this.bank = bank.trim();
        this.accountNumber = accountNumber.trim();
        this.bankAccountId = parseBankAccountId(bankAccountId);
        var factory = new JdkClientHttpRequestFactory(HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5)).build());
        factory.setReadTimeout(Duration.ofSeconds(10));
        this.http = RestClient.builder().baseUrl("https://userapi.sepay.vn").requestFactory(factory).build();
    }

    boolean configured() {
        return !token.isBlank() && !bank.isBlank() && !accountNumber.isBlank() && bankAccountId != null;
    }

    private static UUID parseBankAccountId(String value) {
        try {
            return UUID.fromString(value.trim());
        } catch (IllegalArgumentException error) {
            return null;
        }
    }

    Recipient recipient() {
        if (!configured()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Chưa cấu hình tài khoản nhận tiền nạp.");
        }
        return new Recipient(bank, accountNumber, bankAccountId);
    }

    Optional<String> findTransfer(WalletTopUp topUp) {
        if (token.isBlank()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Chưa cấu hình đối soát SePay.");
        }
        try {
            var result = http.get().uri(uri -> uri.path("/v2/transactions")
                            .queryParam("q", topUp.getReference())
                            .queryParam("bank_account_id", topUp.getBankAccountId())
                            .queryParam("transfer_type", "in")
                            .queryParam("amount_in_min", topUp.getAmount())
                            .queryParam("amount_in_max", topUp.getAmount())
                            .queryParam("per_page", 100)
                            .build())
                    .headers(headers -> headers.setBearerAuth(token))
                    .retrieve().body(Transactions.class);
            if (result == null || !"success".equals(result.status()) || result.data() == null) {
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "SePay chưa trả về kết quả đối soát hợp lệ.");
            }
            return result.data().stream().filter(transfer -> transfer.matches(topUp)).map(Transfer::id).findFirst();
        } catch (RestClientException error) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Chưa thể đối soát với SePay. Vui lòng thử lại.");
        }
    }

    record Recipient(String bank, String accountNumber, UUID bankAccountId) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    record Transactions(String status, List<Transfer> data) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    record Transfer(String id, @JsonProperty("bank_account_id") String bankAccountId,
                    @JsonProperty("account_number") String accountNumber, @JsonProperty("transfer_type") String direction,
                    @JsonProperty("amount_in") BigDecimal amountIn, @JsonProperty("transaction_content") String content) {
        boolean matches(WalletTopUp topUp) {
            if (id == null || id.isBlank() || !"in".equals(direction)
                    || !topUp.getBankAccountId().toString().equalsIgnoreCase(bankAccountId)
                    || !topUp.getAccountNumber().equals(accountNumber)
                    || amountIn == null || amountIn.compareTo(BigDecimal.valueOf(topUp.getAmount())) != 0
                    || content == null) return false;

            var references = REFERENCE.matcher(content);
            return references.find() && topUp.getReference().equalsIgnoreCase(references.group()) && !references.find();
        }
    }
}
