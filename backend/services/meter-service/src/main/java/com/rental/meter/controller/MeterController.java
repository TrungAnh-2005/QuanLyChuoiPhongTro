package com.rental.meter.controller;

import com.rental.meter.dto.*;
import com.rental.meter.entity.MeterType;
import com.rental.meter.service.MeterService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/meters")
@RequiredArgsConstructor
public class MeterController {

    private final MeterService meterService;

    @GetMapping({ "", "/readings" })
    public ResponseEntity<ApiResponse<List<MeterReadingResponse>>> getAllReadings() {
        List<MeterReadingResponse> response = meterService.getAllReadings();
        return ResponseEntity.ok(ApiResponse.success(response, "Get all meter readings successfully"));
    }

    @PostMapping("/readings")
    public ResponseEntity<ApiResponse<MeterReadingResponse>> recordReading(@Valid @RequestBody RecordMeterReadingRequest request) {
        MeterReadingResponse response = meterService.recordReading(request);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.success(response, "Meter reading recorded successfully"));
    }

    @GetMapping("/rooms/{roomId}/latest")
    public ResponseEntity<ApiResponse<MeterReadingResponse>> getLatestReading(
            @PathVariable Long roomId,
            @RequestParam MeterType meterType
    ) {
        MeterReadingResponse response = meterService.getLatestReading(roomId, meterType);
        return ResponseEntity.ok(ApiResponse.success(response, "Get latest meter reading successfully"));
    }

    public record ConfirmMeterPeriodRequest(String period, Long tenantId) {}

    @GetMapping("/rooms/{roomId}")
    public ResponseEntity<ApiResponse<List<MeterReadingResponse>>> getReadingsByRoom(@PathVariable Long roomId) {
        List<MeterReadingResponse> response = meterService.getReadingsByRoom(roomId);
        return ResponseEntity.ok(ApiResponse.success(response, "Get meter readings successfully"));
    }

    @PostMapping("/rooms/{roomId}/confirm")
    public ResponseEntity<ApiResponse<List<MeterReadingResponse>>> confirmRoomPeriod(
            @PathVariable Long roomId,
            @RequestBody ConfirmMeterPeriodRequest request,
            @RequestHeader(value = "X-User-Id", required = false) String userIdHeader
    ) {
        Long fallbackUserId = null;
        if (userIdHeader != null && !userIdHeader.isBlank()) {
            try {
                fallbackUserId = Long.parseLong(userIdHeader.trim());
            } catch (NumberFormatException ignored) {
                fallbackUserId = null;
            }
        }
        Long resolvedTenantId = request != null && request.tenantId() != null ? request.tenantId() : fallbackUserId;
        String period = request != null ? request.period() : null;
        List<MeterReadingResponse> response = meterService.confirmRoomPeriod(roomId, period, resolvedTenantId);
        return ResponseEntity.ok(ApiResponse.success(response, "Meter readings confirmed successfully"));
    }

}
