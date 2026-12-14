package com.rental.billing.service;

import com.rental.billing.entity.Invoice;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpEntity;
import org.springframework.web.client.RestTemplate;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class InvoiceNotificationDispatcherTest {

    @Test
    @SuppressWarnings("unchecked")
    void notifyInvoicePaidNotifiesBothRoomResidentsAndBoardingHouseStaff() {
        RestTemplate restTemplate = mock(RestTemplate.class);
        InvoiceNotificationDispatcher dispatcher = new InvoiceNotificationDispatcher(restTemplate);

        when(restTemplate.getForObject("http://127.0.0.1:8082/api/rooms/332", Map.class))
                .thenReturn(Map.of("data", Map.of(
                        "roomNumber", "101",
                        "boardingHouseName", "Trọ TA",
                        "boardingHouseOwnerId", 47L
                )));
        when(restTemplate.getForObject("http://127.0.0.1:8084/api/contracts", Map.class))
                .thenReturn(Map.of("data", List.of(
                        Map.of("roomId", 332L, "tenantId", 25L, "status", "ACTIVE")
                )));
        when(restTemplate.getForObject("http://127.0.0.1:8083/api/tenants/members", Map.class))
                .thenReturn(Map.of("data", List.of(
                        Map.of("roomId", 332L, "tenantId", 25L, "status", "ACTIVE"),
                        Map.of("roomId", 332L, "tenantId", 26L, "status", "ACTIVE")
                )));
        when(restTemplate.getForObject("http://127.0.0.1:8083/api/tenants", Map.class))
                .thenReturn(Map.of("data", List.of(
                        Map.of("id", 25L, "userId", 51L),
                        Map.of("id", 26L, "userId", 52L)
                )));

        Invoice invoice = Invoice.builder()
                .id(20L)
                .invoiceCode("INV-202612-0F641D")
                .contractId(18L)
                .roomId(332L)
                .tenantId(25L)
                .month(12)
                .year(2026)
                .roomFee(new BigDecimal("3500000"))
                .totalAmount(new BigDecimal("4100000"))
                .paidByName("Nhung")
                .paymentMethod("SEPAY")
                .build();

        dispatcher.notifyInvoicePaidSync(invoice);

        ArgumentCaptor<HttpEntity<Map<String, Object>>> captor = ArgumentCaptor.forClass(HttpEntity.class);
        verify(restTemplate, times(3)).postForObject(
                eq("http://127.0.0.1:8089/api/notifications"),
                captor.capture(),
                eq(Map.class)
        );

        List<Map<String, Object>> payloads = captor.getAllValues().stream()
                .map(HttpEntity::getBody)
                .toList();

        List<Long> notifiedUsers = payloads.stream()
                .map(body -> ((Number) body.get("userId")).longValue())
                .toList();
        assertEquals(List.of(51L, 52L, 47L), notifiedUsers);
        assertTrue(payloads.stream().allMatch(body -> "INVOICE_PAID".equals(body.get("type"))));

        Map<String, Object> staffNotif = payloads.stream()
                .filter(body -> Long.valueOf(47L).equals(((Number) body.get("userId")).longValue()))
                .findFirst()
                .orElseThrow();
        assertEquals("Đã nhận thanh toán hóa đơn Phòng 101 (Tháng 12/2026)", staffNotif.get("title"));
        String staffContent = String.valueOf(staffNotif.get("content"));
        assertTrue(staffContent.contains("Nhung"));
        assertTrue(staffContent.contains("INV-202612-0F641D"));
        assertTrue(staffContent.contains("4.100.000"));
        assertTrue(staffContent.contains("SePay"));
    }
}
