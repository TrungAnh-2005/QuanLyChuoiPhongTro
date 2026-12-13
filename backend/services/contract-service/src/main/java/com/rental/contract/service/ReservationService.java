package com.rental.contract.service;

import com.rental.contract.client.RoomClient;
import com.rental.contract.client.TenantClient;
import com.rental.contract.client.dto.RoomDto;
import com.rental.contract.client.dto.TenantDto;
import com.rental.contract.entity.DepositReceipt;
import com.rental.contract.entity.RoomRequest;
import com.rental.contract.repository.DepositReceiptRepository;
import com.rental.contract.repository.RoomRequestRepository;
import feign.FeignException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.text.NumberFormat;
import java.time.LocalDateTime;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Supplier;

@Service
@Slf4j
@RequiredArgsConstructor
public class ReservationService {
    private final RoomRequestRepository requests;
    private final DepositReceiptRepository receipts;
    private final RoomClient rooms;
    private final ContractService contracts;
    private final PlatformTransactionManager transactionManager;

    @Value("${contract.reservation.hold-hours:24}")
    private long holdHours = 24;

    @Value("${services.notification.url:http://127.0.0.1:8089}")
    private String notificationServiceUrl = "http://127.0.0.1:8089";

    @Autowired(required = false)
    private TenantClient tenantClient;

    private final RestTemplate restTemplate = new RestTemplate();

    public static String normalizeType(String type) {
        if (type == null) return null;
        String normalized = type.trim().toUpperCase(Locale.ROOT);
        return switch (normalized) {
            case "NEW_RENT", "RENTAL", "HOLD" -> "RENT";
            default -> normalized;
        };
    }

    public static boolean isRent(RoomRequest request) {
        return "RENT".equals(normalizeType(request.getType()));
    }

    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public RoomRequest reserve(RoomRequest request) {
        return outsideTransaction(() -> acquireReservation(request));
    }

    private RoomRequest acquireReservation(RoomRequest proposed) {
        if (!isRent(proposed) || proposed.getTenantId() == null || proposed.getTargetRoomId() == null) {
            throw badRequest("A rental request requires tenantId and targetRoomId");
        }
        // No contract DB transaction/connection is held while room-service calls back to GET contracts.
        var room = rooms.getRoomById(proposed.getTargetRoomId()).getData();
        RoomRequest intent;
        try {
            intent = durable(() -> prepareIntent(proposed, room == null ? null : room.getBasePrice()));
        } catch (DataIntegrityViolationException duplicate) {
            // Another concurrent POST may have committed the same tenant/room intent first.
            intent = durable(() -> requests.findReservationIdByKey(key(proposed))
                    .map(this::locked).orElseThrow(() -> duplicate));
        }
        if ("HOLDING".equals(intent.getStatus())) {
            ensureLive(intent);
            return intent;
        }
        if ("APPROVED".equals(intent.getStatus()) && intent.getContractId() != null) return intent;
        if (!"PENDING".equals(intent.getStatus()) || intent.getHoldExpiresAt() == null
                || !intent.getHoldExpiresAt().isAfter(Instant.now())) throw conflict("Reservation intent is no longer live");
        final RoomRequest pending = intent;
        try {
            var response = rooms.acquireHold(pending.getTargetRoomId(), new RoomClient.HoldRequest(
                    pending.getId(), pending.getTenantId(), pending.getHoldExpiresAt()));
            if (response == null || response.getData() == null) {
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Room hold response was incomplete; retry the same reservation");
            }
        } catch (FeignException error) {
            if (error.status() >= 400 && error.status() < 500 && error.status() != 408 && error.status() != 429) {
                durable(() -> {
                    RoomRequest current = locked(pending.getId());
                    if ("PENDING".equals(current.getStatus())) {
                        current.setStatus("REJECTED");
                        current.setReservationKey(null);
                        current.setReviewedAt(LocalDateTime.now());
                        requests.save(current);
                    }
                    return current;
                });
            }
            // Timeout/5xx may have committed remotely: retain the durable PENDING identity for retry.
            throw remoteFailure(error);
        }
        AtomicBoolean newlyHeld = new AtomicBoolean(false);
        RoomRequest finalized = durable(() -> {
            RoomRequest current = locked(pending.getId());
            if ("PENDING".equals(current.getStatus()) && current.getHoldExpiresAt().isAfter(Instant.now())) {
                current.setStatus("HOLDING");
                newlyHeld.set(true);
                requests.save(current);
            }
            return current;
        });
        if (!"HOLDING".equals(finalized.getStatus()) && !"APPROVED".equals(finalized.getStatus())) {
            // Cancellation/expiry can win while the network call is in flight. Undo that late hold.
            release(finalized);
            throw conflict("Reservation was cancelled or expired while acquiring its hold");
        }
        if (newlyHeld.get()) {
            RoomRequest heldSnapshot = finalized;
            RoomDto roomSnapshot = room;
            java.util.concurrent.CompletableFuture.runAsync(() -> notifyLandlordNewDepositRequest(heldSnapshot, roomSnapshot));
        }
        return finalized;
    }

    private RoomRequest prepareIntent(RoomRequest proposed, BigDecimal price) {
        RoomRequest intent = proposed;
        if (proposed.getId() != null) {
            intent = locked(proposed.getId());
        } else {
            var existingId = requests.findReservationIdByKey(key(proposed));
            if (existingId.isEmpty()) {
                existingId = requests.findRecoverableReservationIds(proposed.getTenantId(), proposed.getTargetRoomId(), Instant.now())
                        .stream().findFirst();
            }
            if (existingId.isPresent()) intent = locked(existingId.get());
        }
        if ("HOLDING".equals(intent.getStatus()) || ("APPROVED".equals(intent.getStatus()) && intent.getContractId() != null)) return intent;
        if ("APPROVED".equals(intent.getStatus()) && intent.getHoldExpiresAt() == null) intent.setStatus("PENDING");
        if (!"PENDING".equals(intent.getStatus())) throw conflict("Request cannot acquire a reservation in its current state");
        if (intent.getHoldExpiresAt() != null) return intent; // Retries retain the original price, deadline and identity.
        int months = intent.getDurationMonths() == null ? 12 : intent.getDurationMonths();
        if (months < 1 || months > 120) throw badRequest("Invalid rental duration");
        if (price == null || price.signum() <= 0) throw badRequest("Room must have a positive rental price");
        intent.setType("RENT");
        intent.setContractId(null);
        intent.setDurationMonths(months);
        intent.setRequiredDepositAmount(price);
        intent.setRentalPriceSnapshot(price);
        intent.setPaidDepositAmount(BigDecimal.ZERO);
        if (intent.getDepositApproved() == null) {
            intent.setDepositApproved(false);
        }
        intent.setHoldExpiresAt(Instant.now().plusSeconds(Math.max(1, holdHours) * 3600));
        intent.setReservationKey(key(intent));
        return requests.saveAndFlush(intent);
    }

    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public RoomRequest approveLegacy(Long id) {
        return outsideTransaction(() -> reserve(durable(() -> locked(id))));
    }

    @Transactional(readOnly = true)
    public RoomRequest getRequest(Long id) {
        return requests.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Request not found"));
    }

    @Transactional
    public RoomRequest approveDeposit(Long id) {
        RoomRequest request = locked(id);
        ensureLive(request);
        if (!Boolean.TRUE.equals(request.getDepositApproved())) {
            request.setDepositApproved(true);
            request = requests.save(request);
            RoomRequest approvedSnapshot = request;
            java.util.concurrent.CompletableFuture.runAsync(() -> notifyTenantDepositApproved(approvedSnapshot));
        }
        return request;
    }

    @Transactional
    public RoomRequest confirmReceipt(Long id, BigDecimal amount, String receiptReference) {
        if (amount == null || amount.signum() <= 0 || amount.stripTrailingZeros().scale() > 2
                || amount.compareTo(new BigDecimal("9999999999999.99")) > 0) {
            throw badRequest("Receipt amount must be positive and have at most two decimal places");
        }
        if (receiptReference == null || receiptReference.isBlank() || receiptReference.trim().length() > 150) {
            throw badRequest("A receipt reference of at most 150 characters is required");
        }
        RoomRequest request = locked(id);
        String reference = receiptReference.trim();
        var previous = receipts.findByRequestIdAndReceiptReference(id, reference);
        if (previous.isPresent()) {
            if (previous.get().getAmount().compareTo(amount) != 0) throw conflict("Receipt reference already has a different amount");
            return request;
        }
        ensureLive(request, amount);
        BigDecimal total = request.getPaidDepositAmount().add(amount);
        if (total.compareTo(request.getRequiredDepositAmount()) > 0) throw conflict("Receipt exceeds the remaining deposit");

        receipts.saveAndFlush(DepositReceipt.builder().requestId(id).receiptReference(reference)
                .amount(amount).confirmedAt(LocalDateTime.now()).build());
        request.setPaidDepositAmount(total);
        boolean fullyPaid = total.compareTo(request.getRequiredDepositAmount()) == 0;
        if (fullyPaid) {
            request.setDepositApproved(true);
            var contract = contracts.createReservedContract(request);
            request.setContractId(contract.getId());
            request.setStatus("APPROVED");
            request.setReservationKey(null);
            request.setReviewedAt(LocalDateTime.now());
        }
        RoomRequest saved = requests.save(request);
        if (fullyPaid) {
            RoomRequest paidSnapshot = saved;
            java.util.concurrent.CompletableFuture.runAsync(() -> notifyDepositPaid(paidSnapshot));
        }
        return saved;
    }

    @Transactional
    public RoomRequest cancel(Long id) {
        RoomRequest request = locked(id);
        if (!isRent(request)) throw badRequest("Only rental reservations use this cancellation endpoint");
        if ("CANCELLED".equals(request.getStatus()) || "EXPIRED".equals(request.getStatus())) return request;
        if (!"HOLDING".equals(request.getStatus()) && !"PENDING".equals(request.getStatus())) {
            throw conflict("An active rental contract cannot be cancelled as a reservation");
        }
        if (request.getHoldExpiresAt() != null) release(request);
        request.setStatus("CANCELLED");
        request.setReservationKey(null);
        request.setReviewedAt(LocalDateTime.now());
        return requests.save(request);
    }

    @Transactional
    public void deleteUnpaidReservation(Long id, Long tenantId) {
        RoomRequest request = locked(id);
        if (tenantId != null && !java.util.Objects.equals(request.getTenantId(), tenantId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Bạn không có quyền xóa yêu cầu này");
        }
        if ("APPROVED".equals(request.getStatus())) {
            throw conflict("Không thể xóa yêu cầu đã được phê duyệt");
        }
        if (request.getPaidDepositAmount() != null && request.getPaidDepositAmount().signum() > 0) {
            throw conflict("Yêu cầu đã ghi nhận tiền cọc, vui lòng liên hệ quản lý để xử lý");
        }
        if (isRent(request) && request.getHoldExpiresAt() != null
                && ("HOLDING".equals(request.getStatus()) || "PENDING".equals(request.getStatus()))) {
            release(request);
        }
        requests.deleteById(id);
    }

    @Transactional
    public void expireHolds() {
        for (Long id : requests.findExpiredReservationIds(Instant.now())) {
            RoomRequest request = locked(id);
            if (!("HOLDING".equals(request.getStatus()) || "PENDING".equals(request.getStatus()))
                    || request.getHoldExpiresAt() == null || request.getHoldExpiresAt().isAfter(Instant.now())) continue;
            try {
                release(request);
            } catch (ResponseStatusException | FeignException error) {
                log.warn("Could not release expired reservation {}; retaining it for reconciliation/retry", id, error);
                continue;
            }
            request.setStatus("EXPIRED");
            request.setReservationKey(null);
            request.setReviewedAt(LocalDateTime.now());
            requests.save(request);
        }
    }

    @Transactional(readOnly = true)
    public List<DepositReceipt> receipts(Long id) {
        if (!requests.existsById(id)) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Request not found");
        return receipts.findByRequestIdOrderByIdAsc(id);
    }

    private RoomRequest locked(Long id) {
        return requests.findForReservation(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Request not found"));
    }

    private void ensureLive(RoomRequest request) {
        ensureLive(request, null);
    }

    private void ensureLive(RoomRequest request, BigDecimal receiptAmount) {
        if (!isRent(request) || !"HOLDING".equals(request.getStatus()) || request.getHoldExpiresAt() == null
                || request.getRequiredDepositAmount() == null
                || request.getPaidDepositAmount() == null) {
            throw conflict("Reservation is no longer accepting deposit receipts");
        }
        if (!request.getHoldExpiresAt().isAfter(Instant.now())) {
            // Remote confirmation may have succeeded immediately before the local transaction rolled back.
            // Reconcile only that already occupied, same-token room and only against the full deposit.
            if (receiptAmount == null || request.getPaidDepositAmount().add(receiptAmount)
                    .compareTo(request.getRequiredDepositAmount()) != 0) throw conflict("Reservation has expired");
            var room = rooms.getRoomById(request.getTargetRoomId()).getData();
            if (room == null || !"OCCUPIED".equals(room.getStatus())
                    || !java.util.Objects.equals(room.getHoldRequestId(), request.getId())) {
                throw conflict("Reservation has expired");
            }
        }
    }

    private void release(RoomRequest request) {
        try {
            rooms.releaseHold(request.getTargetRoomId(), request.getId());
        } catch (FeignException error) {
            // A previously expired hold can already have been replaced by another reservation.
            // Never modify that new owner's room or discard this request's payment history.
            if (error.status() != 409 || request.getHoldExpiresAt() == null
                    || request.getHoldExpiresAt().isAfter(Instant.now())) throw remoteFailure(error);
            var currentRoom = rooms.getRoomById(request.getTargetRoomId()).getData();
            if (currentRoom == null || java.util.Objects.equals(currentRoom.getHoldRequestId(), request.getId())) {
                throw remoteFailure(error);
            }
        }
    }

    private static String key(RoomRequest request) {
        return request.getTenantId() + ":" + request.getTargetRoomId();
    }

    private <T> T durable(Supplier<T> work) {
        TransactionTemplate transaction = new TransactionTemplate(transactionManager);
        transaction.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        return transaction.execute(status -> work.get());
    }

    private <T> T outsideTransaction(Supplier<T> work) {
        TransactionTemplate transaction = new TransactionTemplate(transactionManager);
        transaction.setPropagationBehavior(TransactionDefinition.PROPAGATION_NOT_SUPPORTED);
        return transaction.execute(status -> work.get());
    }

    private static ResponseStatusException remoteFailure(FeignException error) {
        return new ResponseStatusException(error.status() == 409 ? HttpStatus.CONFLICT : HttpStatus.BAD_GATEWAY,
                error.status() == 409 ? "Room reservation conflicts with its current state" : "Room service could not complete the reservation", error);
    }

    private static ResponseStatusException badRequest(String message) { return new ResponseStatusException(HttpStatus.BAD_REQUEST, message); }
    private static ResponseStatusException conflict(String message) { return new ResponseStatusException(HttpStatus.CONFLICT, message); }

    private void notifyLandlordNewDepositRequest(RoomRequest request, RoomDto room) {
        if (room == null || room.getBoardingHouseOwnerId() == null) return;
        TenantDto tenant = fetchTenantSafely(request.getTenantId());
        String tenantLabel = tenant != null && tenant.getFullName() != null ? tenant.getFullName() : "Khách thuê #" + request.getTenantId();
        String roomLabel = room.getRoomNumber() != null ? room.getRoomNumber() : "#" + request.getTargetRoomId();
        String houseLabel = room.getBoardingHouseName() != null ? " (" + room.getBoardingHouseName() + ")" : "";
        String amountText = formatVnd(request.getRequiredDepositAmount());
        String title = "Yêu cầu đặt cọc mới - Phòng " + roomLabel;
        String content = tenantLabel + " vừa gửi yêu cầu đặt cọc Phòng " + roomLabel + houseLabel
                + " với số tiền cọc 1 tháng tiền phòng là " + amountText
                + ". Vui lòng mở Đơn cư dân & đặt cọc để xác nhận cho khách thanh toán.";
        sendNotification(room.getBoardingHouseOwnerId(), title, content, "DEPOSIT_REQUEST");
    }

    private void notifyTenantDepositApproved(RoomRequest request) {
        TenantDto tenant = fetchTenantSafely(request.getTenantId());
        if (tenant == null || tenant.getUserId() == null) return;
        RoomDto room = fetchRoomSafely(request.getTargetRoomId());
        String roomLabel = room != null && room.getRoomNumber() != null ? room.getRoomNumber() : "#" + request.getTargetRoomId();
        String houseLabel = room != null && room.getBoardingHouseName() != null ? " - " + room.getBoardingHouseName() : "";
        String amountText = formatVnd(request.getRequiredDepositAmount());
        String title = "Chủ trọ đã xác nhận cho đặt cọc phòng " + roomLabel;
        String content = "Yêu cầu đặt cọc Phòng " + roomLabel + houseLabel + " đã được chủ trọ xác nhận. "
                + "Vui lòng bấm vào thông báo này để thanh toán tiền cọc 1 tháng (" + amountText + ") qua VNPay, MoMo hoặc SePay.";
        sendNotification(tenant.getUserId(), title, content, "DEPOSIT_APPROVED");
    }

    private void notifyDepositPaid(RoomRequest request) {
        RoomDto room = fetchRoomSafely(request.getTargetRoomId());
        TenantDto tenant = fetchTenantSafely(request.getTenantId());
        String roomLabel = room != null && room.getRoomNumber() != null ? room.getRoomNumber() : "#" + request.getTargetRoomId();
        String amountText = formatVnd(request.getRequiredDepositAmount());
        if (tenant != null && tenant.getUserId() != null) {
            sendNotification(
                    tenant.getUserId(),
                    "Đặt cọc Phòng " + roomLabel + " thành công",
                    "Bạn đã thanh toán đủ tiền cọc (" + amountText + ") cho Phòng " + roomLabel + ". Hợp đồng thuê phòng đã được kích hoạt tại Trọ của bạn!",
                    "DEPOSIT_PAID"
            );
        }
        if (room != null && room.getBoardingHouseOwnerId() != null) {
            String tenantLabel = tenant != null && tenant.getFullName() != null ? tenant.getFullName() : "Khách thuê #" + request.getTenantId();
            sendNotification(
                    room.getBoardingHouseOwnerId(),
                    "Đã nhận đủ tiền cọc Phòng " + roomLabel,
                    tenantLabel + " đã thanh toán đủ " + amountText + " tiền cọc cho Phòng " + roomLabel + ". Hợp đồng đã tự động kích hoạt.",
                    "DEPOSIT_PAID"
            );
        }
    }

    private TenantDto fetchTenantSafely(Long tenantId) {
        if (tenantClient == null || tenantId == null) return null;
        try {
            var res = tenantClient.getTenantById(tenantId);
            TenantDto detail = res != null ? res.getData() : null;
            if (detail != null && detail.getUserId() != null) {
                return detail;
            }
            var listRes = tenantClient.getTenants();
            if (listRes != null && listRes.getData() != null) {
                return listRes.getData().stream()
                        .filter(t -> tenantId.equals(t.getId()))
                        .findFirst()
                        .orElse(detail);
            }
            return detail;
        } catch (Exception ex) {
            log.debug("Could not resolve tenant {} for notification: {}", tenantId, ex.getMessage());
            return null;
        }
    }

    private RoomDto fetchRoomSafely(Long roomId) {
        if (rooms == null || roomId == null) return null;
        try {
            var res = rooms.getRoomById(roomId);
            return res != null ? res.getData() : null;
        } catch (Exception ex) {
            log.debug("Could not resolve room {} for notification: {}", roomId, ex.getMessage());
            return null;
        }
    }

    private String formatVnd(BigDecimal amount) {
        if (amount == null) return "0 đ";
        NumberFormat fmt = NumberFormat.getNumberInstance(Locale.forLanguageTag("vi-VN"));
        return fmt.format(amount) + " đ";
    }

    private void sendNotification(Long userId, String title, String content, String type) {
        if (userId == null || notificationServiceUrl == null || notificationServiceUrl.isBlank()) return;
        try {
            HttpHeaders headers = new HttpHeaders();
            headers.setContentType(MediaType.APPLICATION_JSON);
            headers.set("X-User-Roles", "ROLE_ADMIN");
            HttpEntity<Map<String, Object>> entity = new HttpEntity<>(
                    Map.of("userId", userId, "title", title, "content", content, "type", type),
                    headers
            );
            restTemplate.postForObject(notificationServiceUrl + "/api/notifications", entity, Map.class);
        } catch (Exception ex) {
            log.warn("Failed to send {} notification to user {}: {}", type, userId, ex.getMessage());
        }
    }
}
