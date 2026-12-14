package com.rental.meter.service.impl;

import com.rental.meter.dto.*;
import com.rental.meter.entity.Meter;
import com.rental.meter.entity.MeterReading;
import com.rental.meter.entity.MeterType;
import com.rental.meter.exception.AppException;
import com.rental.meter.repository.MeterDisputeRepository;
import com.rental.meter.repository.MeterReadingRepository;
import com.rental.meter.repository.MeterRepository;
import com.rental.meter.service.MeterService;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class MeterServiceImpl implements MeterService {

    private static final String STATUS_PENDING = "PENDING";
    private static final String STATUS_CONFIRMED = "CONFIRMED";
    private static final String STATUS_AUTO_CONFIRMED = "AUTO_CONFIRMED";

    private final MeterRepository meterRepository;
    private final MeterReadingRepository readingRepository;

    @Autowired(required = false)
    private MeterDisputeRepository disputeRepository;

    @Override
    @Transactional
    public List<MeterReadingResponse> getAllReadings() {
        autoConfirmExpiredReadings();
        return readingRepository.findAll().stream()
                .sorted((a, b) -> {
                    int dateCmp = b.getReadingDate().compareTo(a.getReadingDate());
                    return dateCmp != 0 ? dateCmp : Long.compare(b.getId(), a.getId());
                })
                .map(this::mapToReadingResponse)
                .collect(Collectors.toList());
    }

    @Override
    @Transactional
    public MeterReadingResponse recordReading(RecordMeterReadingRequest request) {
        Meter meter = meterRepository.findByRoomIdAndMeterType(request.getRoomId(), request.getMeterType())
                .orElseGet(() -> meterRepository.save(Meter.builder()
                        .roomId(request.getRoomId())
                        .meterType(request.getMeterType())
                        .serialNumber(request.getMeterType().name() + "-" + request.getRoomId())
                        .build()));

        LocalDate targetDate = request.getReadingDate() != null ? request.getReadingDate() : LocalDate.now();
        var history = readingRepository.findByRoomIdOrderByReadingDateDesc(request.getRoomId()).stream()
                .filter(r -> r.getMeterType() == request.getMeterType())
                .toList();
        var current = history.stream()
                .filter(r -> YearMonth.from(r.getReadingDate()).equals(YearMonth.from(targetDate)))
                .findFirst();
        double oldReading = current.map(MeterReading::getOldReading)
                .orElseGet(() -> history.stream()
                        .filter(r -> r.getReadingDate().isBefore(targetDate.withDayOfMonth(1)))
                        .findFirst()
                        .map(MeterReading::getNewReading)
                        .orElse(0.0));
        double newReading = request.getNewReading();

        if (newReading < oldReading) {
            throw new AppException(
                    "New reading (" + newReading + ") must be greater than or equal to old reading (" + oldReading + ")",
                    HttpStatus.BAD_REQUEST,
                    "INVALID_METER_READING"
            );
        }

        double usageAmount = BigDecimal.valueOf(newReading - oldReading)
                .setScale(2, RoundingMode.HALF_UP)
                .doubleValue();

        BigDecimal fee = BigDecimal.valueOf(usageAmount)
                .multiply(request.getUnitPrice())
                .setScale(2, RoundingMode.HALF_UP);

        LocalDate readingDate = request.getReadingDate() != null ? request.getReadingDate() : LocalDate.now();
        LocalDateTime now = LocalDateTime.now();

        MeterReading reading = MeterReading.builder()
                .id(current.map(MeterReading::getId).orElse(null))
                .createdAt(current.map(MeterReading::getCreatedAt).orElse(null))
                .meterId(meter.getId())
                .roomId(request.getRoomId())
                .meterType(request.getMeterType())
                .oldReading(oldReading)
                .newReading(newReading)
                .readingDate(readingDate)
                .unitPrice(request.getUnitPrice())
                .usageAmount(usageAmount)
                .fee(fee)
                .confirmationStatus(STATUS_PENDING)
                .confirmedAt(null)
                .confirmedByTenantId(null)
                .autoConfirmAt(now.plusDays(1))
                .build();

        MeterReading saved = readingRepository.save(reading);
        return mapToReadingResponse(saved);
    }

    @Override
    @Transactional
    public MeterReadingResponse getLatestReading(Long roomId, MeterType meterType) {
        autoConfirmExpiredReadings();
        MeterReading reading = readingRepository.findFirstByRoomIdAndMeterTypeOrderByReadingDateDesc(roomId, meterType)
                .orElseThrow(() -> new AppException(
                        "No meter reading found for room " + roomId + " and type " + meterType,
                        HttpStatus.NOT_FOUND,
                        "METER_READING_NOT_FOUND"
                ));

        return mapToReadingResponse(reading);
    }

    @Override
    @Transactional
    public List<MeterReadingResponse> getReadingsByRoom(Long roomId) {
        autoConfirmExpiredReadings();
        return readingRepository.findByRoomIdOrderByReadingDateDesc(roomId).stream()
                .map(this::mapToReadingResponse)
                .collect(Collectors.toList());
    }

    @Override
    @Transactional
    public List<MeterReadingResponse> confirmRoomPeriod(Long roomId, String period, Long tenantId) {
        if (period == null || period.isBlank()) {
            throw new AppException("Kỳ xác nhận (YYYY-MM) là bắt buộc", HttpStatus.BAD_REQUEST, "INVALID_PERIOD");
        }
        YearMonth targetPeriod;
        try {
            targetPeriod = YearMonth.parse(period.trim());
        } catch (DateTimeParseException ex) {
            throw new AppException("Định dạng kỳ không hợp lệ (cần YYYY-MM): " + period, HttpStatus.BAD_REQUEST, "INVALID_PERIOD");
        }

        autoConfirmExpiredReadings();

        String normalizedPeriod = targetPeriod.toString();
        if (hasPendingDispute(roomId, normalizedPeriod)) {
            throw new AppException(
                    "Phòng đang có khiếu nại chỉ số chờ xử lý cho kỳ này, vui lòng chờ quản lý phản hồi.",
                    HttpStatus.CONFLICT,
                    "METER_DISPUTE_PENDING"
            );
        }

        List<MeterReading> periodReadings = readingRepository.findByRoomIdOrderByReadingDateDesc(roomId).stream()
                .filter(r -> r.getReadingDate() != null && YearMonth.from(r.getReadingDate()).equals(targetPeriod))
                .toList();

        if (periodReadings.isEmpty()) {
            throw new AppException("Không tìm thấy chỉ số điện nước cho kỳ " + period, HttpStatus.NOT_FOUND, "METER_READING_NOT_FOUND");
        }

        LocalDateTime now = LocalDateTime.now();
        List<MeterReading> toUpdate = new ArrayList<>();
        for (MeterReading reading : periodReadings) {
            if (reading.getConfirmationStatus() == null || STATUS_PENDING.equals(reading.getConfirmationStatus())) {
                reading.setConfirmationStatus(STATUS_CONFIRMED);
                reading.setConfirmedAt(now);
                reading.setConfirmedByTenantId(tenantId);
                if (reading.getAutoConfirmAt() == null) {
                    reading.setAutoConfirmAt(resolveAutoConfirmDeadline(reading));
                }
                toUpdate.add(reading);
            }
        }

        if (!toUpdate.isEmpty()) {
            readingRepository.saveAll(toUpdate);
        }

        return periodReadings.stream()
                .map(this::mapToReadingResponse)
                .collect(Collectors.toList());
    }

    @Override
    @Scheduled(fixedDelay = 300_000)
    @Transactional
    public int autoConfirmExpiredReadings() {
        LocalDateTime now = LocalDateTime.now();
        List<MeterReading> pendingReadings = readingRepository.findPendingConfirmations();
        List<MeterReading> expired = new ArrayList<>();

        for (MeterReading reading : pendingReadings) {
            if (reading.getRoomId() != null && reading.getReadingDate() != null
                    && hasPendingDispute(reading.getRoomId(), YearMonth.from(reading.getReadingDate()).toString())) {
                continue;
            }
            LocalDateTime deadline = resolveAutoConfirmDeadline(reading);
            if (deadline != null && !deadline.isAfter(now)) {
                reading.setConfirmationStatus(STATUS_AUTO_CONFIRMED);
                reading.setConfirmedAt(deadline);
                reading.setAutoConfirmAt(deadline);
                expired.add(reading);
            }
        }

        if (!expired.isEmpty()) {
            readingRepository.saveAll(expired);
        }
        return expired.size();
    }

    private boolean hasPendingDispute(Long roomId, String period) {
        if (disputeRepository == null || roomId == null || period == null) {
            return false;
        }
        return disputeRepository.findByRoomId(roomId).stream().anyMatch(d ->
                "PENDING".equalsIgnoreCase(d.getStatus())
                        && Objects.equals(d.getRecordedPeriod(), period));
    }

    private LocalDateTime resolveAutoConfirmDeadline(MeterReading reading) {
        if (reading.getAutoConfirmAt() != null) {
            return reading.getAutoConfirmAt();
        }
        if (reading.getCreatedAt() != null) {
            return reading.getCreatedAt().plusDays(1);
        }
        if (reading.getReadingDate() != null) {
            return reading.getReadingDate().atStartOfDay().plusDays(1);
        }
        return null;
    }

    private MeterReadingResponse mapToReadingResponse(MeterReading reading) {
        String effectiveStatus = reading.getConfirmationStatus() != null
                ? reading.getConfirmationStatus()
                : STATUS_PENDING;
        LocalDateTime deadline = resolveAutoConfirmDeadline(reading);
        return MeterReadingResponse.builder()
                .id(reading.getId())
                .meterId(reading.getMeterId())
                .roomId(reading.getRoomId())
                .meterType(reading.getMeterType())
                .oldReading(reading.getOldReading())
                .newReading(reading.getNewReading())
                .readingDate(reading.getReadingDate())
                .unitPrice(reading.getUnitPrice())
                .usageAmount(reading.getUsageAmount())
                .fee(reading.getFee())
                .createdAt(reading.getCreatedAt())
                .confirmationStatus(effectiveStatus)
                .confirmedAt(reading.getConfirmedAt())
                .confirmedByTenantId(reading.getConfirmedByTenantId())
                .autoConfirmAt(deadline)
                .build();
    }
}
