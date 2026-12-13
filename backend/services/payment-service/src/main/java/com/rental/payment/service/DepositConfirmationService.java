package com.rental.payment.service;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestTemplate;

import java.math.BigDecimal;
import java.util.Map;

@Slf4j
@Service
public class DepositConfirmationService {

    @Value("${services.contract.url:http://127.0.0.1:8084}")
    private String contractServiceUrl = "http://127.0.0.1:8084";

    private final RestTemplate restTemplate = new RestTemplate();

    @SuppressWarnings("unchecked")
    public Map<String, Object> getDepositRequest(Long requestId) {
        Map<String, Object> response = restTemplate.getForObject(
                contractServiceUrl + "/internal/contracts/requests/" + requestId,
                Map.class
        );
        if (response == null || !(response.get("data") instanceof Map<?, ?> data)) {
            throw new IllegalStateException("Không tìm thấy yêu cầu đặt cọc #" + requestId);
        }
        return (Map<String, Object>) data;
    }

    public void confirmOnlineDeposit(Long requestId, BigDecimal amount, String receiptReference) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        HttpEntity<Map<String, Object>> entity = new HttpEntity<>(
                Map.of("amount", amount, "receiptReference", receiptReference),
                headers
        );
        restTemplate.postForObject(
                contractServiceUrl + "/internal/contracts/requests/" + requestId + "/confirm-online-deposit",
                entity,
                Map.class
        );
        log.info("[DEPOSIT] Confirmed online deposit for requestId={}, amount={}, ref={}", requestId, amount, receiptReference);
    }
}
