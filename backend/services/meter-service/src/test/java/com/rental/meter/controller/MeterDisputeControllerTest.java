package com.rental.meter.controller;

import com.rental.meter.entity.MeterDispute;
import com.rental.meter.entity.MeterReading;
import com.rental.meter.entity.MeterType;
import com.rental.meter.repository.MeterDisputeRepository;
import com.rental.meter.repository.MeterReadingRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class MeterDisputeControllerTest {

    private MeterDisputeRepository disputeRepository;
    private MeterReadingRepository readingRepository;
    private MeterDisputeController controller;

    @BeforeEach
    void setup() {
        disputeRepository = mock(MeterDisputeRepository.class);
        readingRepository = mock(MeterReadingRepository.class);
        controller = new MeterDisputeController(disputeRepository, readingRepository);
        when(disputeRepository.save(any(MeterDispute.class))).thenAnswer(inv -> inv.getArgument(0));
    }

    @Test
    void disputeBlockedWhenPeriodAlreadyConfirmed() {
        when(readingRepository.findByRoomIdOrderByReadingDateDesc(332L)).thenReturn(List.of(
                MeterReading.builder()
                        .id(38L)
                        .roomId(332L)
                        .meterType(MeterType.ELECTRICITY)
                        .readingDate(LocalDate.of(2026, 12, 1))
                        .confirmationStatus("CONFIRMED")
                        .build()
        ));

        var req = new MeterDisputeController.MeterDisputeRequest(
                332L, 27L, "2026-12", "ELECTRICITY",
                new BigDecimal("100"), new BigDecimal("90"),
                "Sai số điện", null, null, null, null, null
        );

        ResponseStatusException ex = assertThrows(ResponseStatusException.class, () -> controller.create(req));
        assertEquals(HttpStatus.CONFLICT, ex.getStatusCode());
        verify(disputeRepository, never()).save(any());
    }

    @Test
    void disputeAllowedWhilePendingAndDuplicatePendingBlocked() {
        when(readingRepository.findByRoomIdOrderByReadingDateDesc(332L)).thenReturn(List.of(
                MeterReading.builder()
                        .id(38L)
                        .roomId(332L)
                        .meterType(MeterType.ELECTRICITY)
                        .readingDate(LocalDate.of(2026, 12, 1))
                        .confirmationStatus("PENDING")
                        .build()
        ));
        when(disputeRepository.findByRoomId(332L)).thenReturn(List.of());

        var req = new MeterDisputeController.MeterDisputeRequest(
                332L, 27L, "2026-12", "ELECTRICITY",
                new BigDecimal("100"), new BigDecimal("90"),
                "Sai số điện", null, null, null, null, null
        );

        var res = controller.create(req);
        assertEquals(true, res.get("success"));
        verify(disputeRepository, times(1)).save(any());

        when(disputeRepository.findByRoomId(332L)).thenReturn(List.of(
                MeterDispute.builder()
                        .id(1L)
                        .roomId(332L)
                        .recordedPeriod("2026-12")
                        .meterType("ELECTRICITY")
                        .status("PENDING")
                        .build()
        ));

        ResponseStatusException dup = assertThrows(ResponseStatusException.class, () -> controller.create(req));
        assertEquals(HttpStatus.CONFLICT, dup.getStatusCode());
        verify(disputeRepository, times(1)).save(any());
    }

    @Test
    void rejectedDisputeAllowsResubmitWhileResolvedDisputeBlocksNewDispute() {
        when(readingRepository.findByRoomIdOrderByReadingDateDesc(332L)).thenReturn(List.of(
                MeterReading.builder()
                        .id(40L)
                        .roomId(332L)
                        .meterType(MeterType.WATER)
                        .readingDate(LocalDate.of(2027, 1, 1))
                        .confirmationStatus("PENDING")
                        .build()
        ));
        when(disputeRepository.findByRoomId(332L)).thenReturn(List.of(
                MeterDispute.builder()
                        .id(10L)
                        .roomId(332L)
                        .recordedPeriod("2027-01")
                        .meterType("WATER")
                        .status("REJECTED")
                        .build()
        ));

        var req = new MeterDisputeController.MeterDisputeRequest(
                332L, 25L, "2027-01", "WATER",
                new BigDecimal("12"), new BigDecimal("11"),
                "Gửi lại ảnh rõ nét hơn", null, null, null, null, null
        );

        var res = controller.create(req);
        assertEquals(true, res.get("success"));
        verify(disputeRepository, times(1)).save(any());

        when(disputeRepository.findByRoomId(332L)).thenReturn(List.of(
                MeterDispute.builder()
                        .id(11L)
                        .roomId(332L)
                        .recordedPeriod("2027-01")
                        .meterType("WATER")
                        .status("RESOLVED")
                        .build()
        ));

        var elecReq = new MeterDisputeController.MeterDisputeRequest(
                332L, 25L, "2027-01", "ELECTRICITY",
                new BigDecimal("100"), new BigDecimal("95"),
                "Khiếu nại sau khi đã xử lý", null, null, null, null, null
        );

        ResponseStatusException blocked = assertThrows(ResponseStatusException.class, () -> controller.create(elecReq));
        assertEquals(HttpStatus.CONFLICT, blocked.getStatusCode());
        verify(disputeRepository, times(1)).save(any());
    }
}
