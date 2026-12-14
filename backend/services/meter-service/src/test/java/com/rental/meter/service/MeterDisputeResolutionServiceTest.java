package com.rental.meter.service;

import com.rental.meter.entity.MeterDispute;
import com.rental.meter.entity.MeterReading;
import com.rental.meter.entity.MeterType;
import com.rental.meter.repository.MeterReadingRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpEntity;
import org.springframework.web.client.RestTemplate;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class MeterDisputeResolutionServiceTest {

    private MeterReadingRepository readingRepository;
    private RestTemplate restTemplate;
    private MeterDisputeResolutionService service;

    @BeforeEach
    void setup() {
        readingRepository = mock(MeterReadingRepository.class);
        restTemplate = mock(RestTemplate.class);
        service = new MeterDisputeResolutionService(readingRepository, restTemplate);
        when(readingRepository.save(any(MeterReading.class))).thenAnswer(inv -> inv.getArgument(0));
        when(readingRepository.saveAll(any())).thenAnswer(inv -> inv.getArgument(0));
    }

    @Test
    @SuppressWarnings("unchecked")
    void resolveDisputeAdjustsReadingReconcilesPaidInvoiceAndRefundsWallet() {
        MeterReading waterReading = MeterReading.builder()
                .id(39L)
                .roomId(332L)
                .meterType(MeterType.WATER)
                .oldReading(0.0)
                .newReading(10.0)
                .usageAmount(10.0)
                .unitPrice(new BigDecimal("25000.00"))
                .fee(new BigDecimal("250000.00"))
                .readingDate(LocalDate.of(2026, 12, 1))
                .confirmationStatus("PENDING")
                .build();
        MeterReading elecReading = MeterReading.builder()
                .id(38L)
                .roomId(332L)
                .meterType(MeterType.ELECTRICITY)
                .oldReading(0.0)
                .newReading(100.0)
                .usageAmount(100.0)
                .unitPrice(new BigDecimal("3500.00"))
                .fee(new BigDecimal("350000.00"))
                .readingDate(LocalDate.of(2026, 12, 1))
                .confirmationStatus("PENDING")
                .build();
        when(readingRepository.findByRoomIdOrderByReadingDateDesc(332L)).thenReturn(List.of(waterReading, elecReading));

        when(restTemplate.postForObject(
                eq("http://127.0.0.1:8086/api/invoices/reconcile-meter-dispute"),
                any(HttpEntity.class),
                eq(Map.class)
        )).thenReturn(Map.of("data", Map.of(
                "invoiceFound", true,
                "invoiceCode", "INV-202612-0F641D",
                "invoiceStatus", "PAID",
                "tenantId", 25L,
                "paidByUserId", 51L,
                "newTotal", new BigDecimal("4075000.00"),
                "refundAmount", new BigDecimal("25000.00")
        )));

        when(restTemplate.postForObject(
                eq("http://127.0.0.1:8087/api/payments/wallet/refund"),
                any(HttpEntity.class),
                eq(Map.class)
        )).thenReturn(Map.of("reference", "REF-KN7", "refundedAmount", 25000L));

        MeterDispute dispute = MeterDispute.builder()
                .id(7L)
                .roomId(332L)
                .tenantId(25L)
                .recordedPeriod("2026-12")
                .meterType("WATER")
                .systemReading(new BigDecimal("10"))
                .reportedReading(new BigDecimal("9"))
                .build();

        var outcome = service.applyResolution(dispute, null);

        assertEquals(new BigDecimal("9"), outcome.adjustedReading());
        assertEquals(0, new BigDecimal("25000.00").compareTo(outcome.refundAmount()));
        assertEquals("REF-KN7", outcome.refundReference());
        assertEquals(9.0, waterReading.getNewReading());
        assertEquals(9.0, waterReading.getUsageAmount());
        assertEquals(0, new BigDecimal("225000.00").compareTo(waterReading.getFee()));
        assertEquals("CONFIRMED", waterReading.getConfirmationStatus());
        assertNotNull(waterReading.getConfirmedAt());
        assertEquals("CONFIRMED", elecReading.getConfirmationStatus());
        assertNotNull(elecReading.getConfirmedAt());

        ArgumentCaptor<HttpEntity<Map<String, Object>>> refundCaptor = ArgumentCaptor.forClass(HttpEntity.class);
        verify(restTemplate).postForObject(
                eq("http://127.0.0.1:8087/api/payments/wallet/refund"),
                refundCaptor.capture(),
                eq(Map.class)
        );
        Map<String, Object> refundBody = refundCaptor.getValue().getBody();
        assertNotNull(refundBody);
        assertEquals(51L, ((Number) refundBody.get("userId")).longValue());
        assertEquals(25000L, ((Number) refundBody.get("amount")).longValue());
        assertEquals("REF-KN7", refundBody.get("reference"));
    }

    @Test
    void resolveDisputeOnUnpaidInvoiceAdjustsInvoiceWithoutWalletRefund() {
        MeterReading waterReading = MeterReading.builder()
                .id(39L)
                .roomId(332L)
                .meterType(MeterType.WATER)
                .oldReading(0.0)
                .newReading(10.0)
                .usageAmount(10.0)
                .unitPrice(new BigDecimal("25000.00"))
                .fee(new BigDecimal("250000.00"))
                .readingDate(LocalDate.of(2026, 12, 1))
                .confirmationStatus("PENDING")
                .build();
        MeterReading elecReading = MeterReading.builder()
                .id(38L)
                .roomId(332L)
                .meterType(MeterType.ELECTRICITY)
                .oldReading(0.0)
                .newReading(100.0)
                .usageAmount(100.0)
                .unitPrice(new BigDecimal("3500.00"))
                .fee(new BigDecimal("350000.00"))
                .readingDate(LocalDate.of(2026, 12, 1))
                .confirmationStatus("PENDING")
                .build();
        when(readingRepository.findByRoomIdOrderByReadingDateDesc(332L)).thenReturn(List.of(waterReading, elecReading));

        when(restTemplate.postForObject(
                eq("http://127.0.0.1:8086/api/invoices/reconcile-meter-dispute"),
                any(HttpEntity.class),
                eq(Map.class)
        )).thenReturn(Map.of("data", Map.of(
                "invoiceFound", true,
                "invoiceCode", "INV-202612-0F641D",
                "invoiceStatus", "UNPAID",
                "newTotal", new BigDecimal("4075000.00"),
                "refundAmount", BigDecimal.ZERO
        )));

        MeterDispute dispute = MeterDispute.builder()
                .id(8L)
                .roomId(332L)
                .tenantId(25L)
                .recordedPeriod("2026-12")
                .meterType("WATER")
                .systemReading(new BigDecimal("10"))
                .reportedReading(new BigDecimal("9"))
                .build();

        var outcome = service.applyResolution(dispute, new BigDecimal("9"));

        assertEquals(0, BigDecimal.ZERO.compareTo(outcome.refundAmount()));
        assertNull(outcome.refundReference());
        verify(restTemplate, never()).postForObject(
                eq("http://127.0.0.1:8087/api/payments/wallet/refund"),
                any(),
                eq(Map.class)
        );
    }
}
