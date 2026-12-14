package com.rental.meter.service;

import com.rental.meter.entity.MeterDispute;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpEntity;
import org.springframework.web.client.RestTemplate;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class MeterDisputeNotificationDispatcherTest {

    @Test
    @SuppressWarnings("unchecked")
    void notifyDisputeCreatedSendsNotificationToOwnerAndRoommates() {
        RestTemplate restTemplate = mock(RestTemplate.class);
        MeterDisputeNotificationDispatcher dispatcher = new MeterDisputeNotificationDispatcher(restTemplate);

        when(restTemplate.getForObject("http://127.0.0.1:8082/api/rooms/332", Map.class))
                .thenReturn(Map.of("data", Map.of(
                        "roomNumber", "101",
                        "boardingHouseName", "Trọ TA",
                        "boardingHouseOwnerId", 47L
                )));
        when(restTemplate.getForObject("http://127.0.0.1:8084/api/contracts", Map.class))
                .thenReturn(Map.of("data", List.of(
                        Map.of("id", 18L, "roomId", 332L, "tenantId", 25L, "status", "ACTIVE")
                )));
        when(restTemplate.getForObject("http://127.0.0.1:8083/api/tenants/members", Map.class))
                .thenReturn(Map.of("data", List.of(
                        Map.of("roomId", 332L, "tenantId", 26L, "status", "ACTIVE"),
                        Map.of("roomId", 332L, "tenantId", 27L, "status", "ACTIVE")
                )));
        when(restTemplate.getForObject("http://127.0.0.1:8083/api/tenants", Map.class))
                .thenReturn(Map.of("data", List.of(
                        Map.of("id", 25L, "userId", 51L, "fullName", "Nhung"),
                        Map.of("id", 26L, "userId", 52L, "fullName", "Ngân"),
                        Map.of("id", 27L, "userId", 53L, "fullName", "Tuấn")
                )));

        MeterDispute dispute = MeterDispute.builder()
                .id(12L)
                .roomId(332L)
                .tenantId(25L)
                .recordedPeriod("2026-12")
                .meterType("WATER")
                .systemReading(new BigDecimal("10.00"))
                .reportedReading(new BigDecimal("9.00"))
                .note("hỏng")
                .build();

        dispatcher.notifyDisputeCreatedSync(dispute);

        ArgumentCaptor<HttpEntity<Map<String, Object>>> captor = ArgumentCaptor.forClass(HttpEntity.class);
        verify(restTemplate, times(3)).postForObject(
                eq("http://127.0.0.1:8089/api/notifications"),
                captor.capture(),
                eq(Map.class)
        );

        List<Map<String, Object>> payloads = captor.getAllValues().stream()
                .map(HttpEntity::getBody)
                .toList();
        List<Long> userIds = payloads.stream()
                .map(p -> ((Number) p.get("userId")).longValue())
                .toList();
        assertEquals(List.of(47L, 52L, 53L), userIds);
        assertFalse(userIds.contains(51L));

        Map<String, Object> staffPayload = payloads.get(0);
        assertEquals("METER_DISPUTE_CREATED", staffPayload.get("type"));
        assertEquals("Khiếu nại chỉ số nước - Phòng 101", staffPayload.get("title"));
        String staffContent = String.valueOf(staffPayload.get("content"));
        assertTrue(staffContent.contains("Nhung"));
        assertTrue(staffContent.contains("12/2026"));
        assertTrue(staffContent.contains("10"));
        assertTrue(staffContent.contains("9"));

        Map<String, Object> roommatePayload = payloads.get(1);
        assertEquals("METER_DISPUTE_CREATED", roommatePayload.get("type"));
        assertEquals("Phòng 101 có khiếu nại chỉ số nước", roommatePayload.get("title"));
        String roommateContent = String.valueOf(roommatePayload.get("content"));
        assertTrue(roommateContent.contains("Nhung"));
        assertTrue(roommateContent.contains("Bảo trì & Sự cố"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void notifyDisputeResolvedSendsNotificationToAllRoomResidents() {
        RestTemplate restTemplate = mock(RestTemplate.class);
        MeterDisputeNotificationDispatcher dispatcher = new MeterDisputeNotificationDispatcher(restTemplate);

        when(restTemplate.getForObject("http://127.0.0.1:8082/api/rooms/332", Map.class))
                .thenReturn(Map.of("data", Map.of(
                        "roomNumber", "101",
                        "boardingHouseName", "Trọ TA",
                        "boardingHouseOwnerId", 47L
                )));
        when(restTemplate.getForObject("http://127.0.0.1:8084/api/contracts", Map.class))
                .thenReturn(Map.of("data", List.of(
                        Map.of("id", 18L, "roomId", 332L, "tenantId", 25L, "status", "ACTIVE")
                )));
        when(restTemplate.getForObject("http://127.0.0.1:8083/api/tenants/members", Map.class))
                .thenReturn(Map.of("data", List.of(
                        Map.of("roomId", 332L, "tenantId", 26L, "status", "ACTIVE"),
                        Map.of("roomId", 332L, "tenantId", 27L, "status", "ACTIVE")
                )));
        when(restTemplate.getForObject("http://127.0.0.1:8083/api/tenants", Map.class))
                .thenReturn(Map.of("data", List.of(
                        Map.of("id", 25L, "userId", 51L, "fullName", "Nhung"),
                        Map.of("id", 26L, "userId", 52L, "fullName", "Ngân"),
                        Map.of("id", 27L, "userId", 53L, "fullName", "Tuấn")
                )));

        MeterDispute dispute = MeterDispute.builder()
                .id(12L)
                .roomId(332L)
                .tenantId(25L)
                .recordedPeriod("2026-12")
                .meterType("WATER")
                .status("RESOLVED")
                .adjustedReading(new BigDecimal("9.00"))
                .resolutionNotes("Đã chốt lại chỉ số 9 và hoàn tiền dư 25.000 đ")
                .build();

        dispatcher.notifyDisputeResolvedSync(dispute);

        ArgumentCaptor<HttpEntity<Map<String, Object>>> captor = ArgumentCaptor.forClass(HttpEntity.class);
        verify(restTemplate, times(3)).postForObject(
                eq("http://127.0.0.1:8089/api/notifications"),
                captor.capture(),
                eq(Map.class)
        );

        List<Map<String, Object>> payloads = captor.getAllValues().stream()
                .map(HttpEntity::getBody)
                .toList();
        List<Long> userIds = payloads.stream()
                .map(p -> ((Number) p.get("userId")).longValue())
                .toList();
        assertEquals(List.of(51L, 52L, 53L), userIds);

        for (Map<String, Object> payload : payloads) {
            assertEquals("METER_DISPUTE_RESOLVED", payload.get("type"));
            assertEquals("Khiếu nại chỉ số nước - Phòng 101 đã được xử lý", payload.get("title"));
            String content = String.valueOf(payload.get("content"));
            assertTrue(content.contains("12/2026"));
            assertTrue(content.contains("Đã chốt lại chỉ số 9"));
        }
    }

    @Test
    @SuppressWarnings("unchecked")
    void notifyDisputeRejectedSendsNotificationToAllRoomResidents() {
        RestTemplate restTemplate = mock(RestTemplate.class);
        MeterDisputeNotificationDispatcher dispatcher = new MeterDisputeNotificationDispatcher(restTemplate);

        when(restTemplate.getForObject("http://127.0.0.1:8082/api/rooms/332", Map.class))
                .thenReturn(Map.of("data", Map.of(
                        "roomNumber", "101",
                        "boardingHouseName", "Trọ TA",
                        "boardingHouseOwnerId", 47L
                )));
        when(restTemplate.getForObject("http://127.0.0.1:8084/api/contracts", Map.class))
                .thenReturn(Map.of("data", List.of(
                        Map.of("id", 18L, "roomId", 332L, "tenantId", 25L, "status", "ACTIVE")
                )));
        when(restTemplate.getForObject("http://127.0.0.1:8083/api/tenants/members", Map.class))
                .thenReturn(Map.of("data", List.of(
                        Map.of("roomId", 332L, "tenantId", 26L, "status", "ACTIVE"),
                        Map.of("roomId", 332L, "tenantId", 27L, "status", "ACTIVE")
                )));
        when(restTemplate.getForObject("http://127.0.0.1:8083/api/tenants", Map.class))
                .thenReturn(Map.of("data", List.of(
                        Map.of("id", 25L, "userId", 51L, "fullName", "Nhung"),
                        Map.of("id", 26L, "userId", 52L, "fullName", "Ngân"),
                        Map.of("id", 27L, "userId", 53L, "fullName", "Tuấn")
                )));

        MeterDispute dispute = MeterDispute.builder()
                .id(12L)
                .roomId(332L)
                .tenantId(25L)
                .recordedPeriod("2026-12")
                .meterType("ELECTRICITY")
                .status("REJECTED")
                .resolutionNotes("Đồng hồ khớp thực tế")
                .build();

        dispatcher.notifyDisputeResolvedSync(dispute);

        ArgumentCaptor<HttpEntity<Map<String, Object>>> captor = ArgumentCaptor.forClass(HttpEntity.class);
        verify(restTemplate, times(3)).postForObject(
                eq("http://127.0.0.1:8089/api/notifications"),
                captor.capture(),
                eq(Map.class)
        );

        List<Map<String, Object>> payloads = captor.getAllValues().stream()
                .map(HttpEntity::getBody)
                .toList();
        List<Long> userIds = payloads.stream()
                .map(p -> ((Number) p.get("userId")).longValue())
                .toList();
        assertEquals(List.of(51L, 52L, 53L), userIds);

        for (Map<String, Object> payload : payloads) {
            assertEquals("METER_DISPUTE_REJECTED", payload.get("type"));
            assertEquals("Khiếu nại chỉ số điện - Phòng 101 bị từ chối", payload.get("title"));
            String content = String.valueOf(payload.get("content"));
            assertTrue(content.contains("12/2026"));
            assertTrue(content.contains("Đồng hồ khớp thực tế"));
        }
    }
}
