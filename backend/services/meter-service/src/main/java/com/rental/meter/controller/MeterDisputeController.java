package com.rental.meter.controller;

import com.rental.meter.entity.MeterDispute;
import com.rental.meter.entity.MeterReading;
import com.rental.meter.entity.MeterType;
import com.rental.meter.repository.MeterDisputeRepository;
import com.rental.meter.repository.MeterReadingRepository;
import com.rental.meter.service.MeterDisputeNotificationDispatcher;
import com.rental.meter.service.MeterDisputeResolutionService;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Map;
import java.util.Objects;

@RestController
@RequestMapping("/api/meters/disputes")
@RequiredArgsConstructor
public class MeterDisputeController {

    private final MeterDisputeRepository meterDisputeRepository;
    private final MeterReadingRepository meterReadingRepository;

    @Autowired(required = false)
    private MeterDisputeNotificationDispatcher notificationDispatcher;

    @Autowired(required = false)
    private MeterDisputeResolutionService resolutionService;

    public record MeterDisputeRequest(
            Long roomId,
            Long tenantId,
            String recordedPeriod,
            String meterType,
            BigDecimal systemReading,
            BigDecimal reportedReading,
            String note,
            String imageUrl,
            String status,
            String resolutionNotes,
            LocalDateTime resolvedAt,
            BigDecimal adjustedReading
    ) {}

    private void requireManager(String roles) {
        if (roles == null || (!roles.contains("ROLE_ADMIN") && !roles.contains("ROLE_STAFF"))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        }
    }

    @GetMapping
    public Map<String, Object> list() {
        return Map.of("success", true, "data", meterDisputeRepository.findAll(Sort.by(Sort.Direction.DESC, "id")));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Map<String, Object> create(@RequestBody MeterDisputeRequest req) {
        if (req.roomId() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "roomId is required");
        }
        if (!"ELECTRICITY".equals(req.meterType()) && !"WATER".equals(req.meterType())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Vui lòng chọn loại khiếu nại Điện hoặc Nước");
        }
        if (req.reportedReading() == null || req.reportedReading().signum() < 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Chỉ số phản ánh phải từ 0 trở lên");
        }
        MeterType type = MeterType.valueOf(req.meterType());
        if (req.recordedPeriod() != null && !req.recordedPeriod().isBlank()) {
            try {
                YearMonth targetPeriod = YearMonth.parse(req.recordedPeriod().trim());
                List<MeterReading> periodReadings = meterReadingRepository.findByRoomIdOrderByReadingDateDesc(req.roomId()).stream()
                        .filter(r -> r.getMeterType() == type
                                && r.getReadingDate() != null
                                && YearMonth.from(r.getReadingDate()).equals(targetPeriod))
                        .toList();
                boolean allConfirmed = !periodReadings.isEmpty() && periodReadings.stream().allMatch(r ->
                        "CONFIRMED".equalsIgnoreCase(r.getConfirmationStatus())
                                || "AUTO_CONFIRMED".equalsIgnoreCase(r.getConfirmationStatus()));
                if (allConfirmed) {
                    throw new ResponseStatusException(HttpStatus.CONFLICT,
                            "Chỉ số kỳ này đã được xác nhận, không thể gửi khiếu nại nữa.");
                }
            } catch (DateTimeParseException ignored) {
            }
        }
        List<MeterDispute> existingDisputes = meterDisputeRepository.findByRoomId(req.roomId());
        boolean alreadyResolved = existingDisputes.stream().anyMatch(d ->
                "RESOLVED".equalsIgnoreCase(d.getStatus())
                        && Objects.equals(d.getRecordedPeriod(), req.recordedPeriod()));
        if (alreadyResolved) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Khiếu nại chỉ số kỳ này đã được xử lý và chốt xác nhận, không thể gửi khiếu nại lại.");
        }
        boolean duplicatePending = existingDisputes.stream().anyMatch(d ->
                "PENDING".equalsIgnoreCase(d.getStatus())
                        && Objects.equals(d.getMeterType(), req.meterType())
                        && Objects.equals(d.getRecordedPeriod(), req.recordedPeriod()));
        if (duplicatePending) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Phòng đã có phiếu khiếu nại chỉ số đang chờ xử lý cho kỳ này.");
        }
        MeterDispute saved = meterDisputeRepository.save(MeterDispute.builder()
                .roomId(req.roomId())
                .tenantId(req.tenantId())
                .recordedPeriod(req.recordedPeriod())
                .meterType(req.meterType())
                .systemReading(req.systemReading())
                .reportedReading(req.reportedReading())
                .note(req.note())
                .imageUrl(req.imageUrl())
                .status(req.status() != null ? req.status() : "PENDING")
                .resolutionNotes(req.resolutionNotes())
                .resolvedAt(req.resolvedAt())
                .build());
        if (notificationDispatcher != null) {
            runAfterCommit(() -> notificationDispatcher.notifyDisputeCreated(saved));
        }
        return Map.of("success", true, "data", saved);
    }

    private void runAfterCommit(Runnable action) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    action.run();
                }
            });
        } else {
            action.run();
        }
    }

    @PatchMapping("/{id}")
    @Transactional
    public Map<String, Object> update(
            @PathVariable Long id,
            @RequestBody MeterDisputeRequest req,
            @RequestHeader("X-User-Roles") String roles
    ) {
        requireManager(roles);
        MeterDispute existing = meterDisputeRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        if (req.roomId() != null) existing.setRoomId(req.roomId());
        if (req.tenantId() != null) existing.setTenantId(req.tenantId());
        if (req.recordedPeriod() != null) existing.setRecordedPeriod(req.recordedPeriod());
        if (req.meterType() != null) existing.setMeterType(req.meterType());
        if (req.systemReading() != null) existing.setSystemReading(req.systemReading());
        if (req.reportedReading() != null) existing.setReportedReading(req.reportedReading());
        if (req.note() != null) existing.setNote(req.note());
        if (req.imageUrl() != null) existing.setImageUrl(req.imageUrl());
        String previousStatus = existing.getStatus();
        boolean statusChanged = req.status() != null && !req.status().equalsIgnoreCase(previousStatus);
        if (req.status() != null) {
            if (!java.util.Set.of("PENDING", "RESOLVED", "REJECTED").contains(req.status())) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid dispute status");
            }
            existing.setStatus(req.status());
            existing.setResolvedAt("PENDING".equals(req.status()) ? null : LocalDateTime.now());
        }
        String manualNotes = req.resolutionNotes() != null ? req.resolutionNotes().trim() : null;
        if (manualNotes != null) {
            existing.setResolutionNotes(manualNotes);
        }
        boolean transitioningToResolved = "RESOLVED".equals(req.status())
                && !"RESOLVED".equalsIgnoreCase(previousStatus);
        if (transitioningToResolved && resolutionService != null) {
            var outcome = resolutionService.applyResolution(existing, req.adjustedReading());
            if (outcome.adjustedReading() != null) {
                existing.setAdjustedReading(outcome.adjustedReading());
            }
            if (outcome.refundAmount() != null) {
                existing.setRefundAmount(outcome.refundAmount());
            }
            if (outcome.refundReference() != null) {
                existing.setRefundReference(outcome.refundReference());
            }
            if (outcome.summaryNote() != null && !outcome.summaryNote().isBlank()) {
                String combinedNotes = (manualNotes != null && !manualNotes.isBlank())
                        ? (manualNotes + " — " + outcome.summaryNote())
                        : outcome.summaryNote();
                existing.setResolutionNotes(combinedNotes);
            }
        }
        MeterDispute saved = meterDisputeRepository.save(existing);
        if (notificationDispatcher != null && statusChanged
                && ("RESOLVED".equalsIgnoreCase(saved.getStatus()) || "REJECTED".equalsIgnoreCase(saved.getStatus()))) {
            runAfterCommit(() -> notificationDispatcher.notifyDisputeResolved(saved));
        }
        return Map.of("success", true, "data", saved);
    }

}

