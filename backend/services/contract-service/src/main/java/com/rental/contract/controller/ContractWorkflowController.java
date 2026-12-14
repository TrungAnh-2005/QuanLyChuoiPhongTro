package com.rental.contract.controller;

import com.rental.contract.client.BillingClient;
import com.rental.contract.client.RoomClient;
import com.rental.contract.client.TenantClient;
import com.rental.contract.client.dto.RoomDto;
import com.rental.contract.client.dto.TenantDto;
import com.rental.contract.dto.CreateContractRequest;
import com.rental.contract.dto.RenewContractRequest;
import com.rental.contract.entity.Contract;
import com.rental.contract.entity.ContractStatus;
import com.rental.contract.entity.MoveOutSettlement;
import com.rental.contract.entity.RoomRequest;
import com.rental.contract.entity.RoomRequestVote;
import com.rental.contract.repository.ContractRepository;
import com.rental.contract.repository.MoveOutSettlementRepository;
import com.rental.contract.repository.RoomRequestRepository;
import com.rental.contract.repository.RoomRequestVoteRepository;
import com.rental.contract.service.ContractService;
import com.rental.contract.service.ReservationService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;
import java.util.concurrent.CompletableFuture;
import java.util.stream.Collectors;

@Slf4j
@RestController
@RequestMapping("/api/contracts")
@RequiredArgsConstructor
public class ContractWorkflowController {

    private final ContractRepository contractRepository;
    private final MoveOutSettlementRepository moveOutSettlementRepository;
    private final RoomRequestRepository roomRequestRepository;
    private final RoomRequestVoteRepository roomRequestVoteRepository;
    private final ContractService contracts;
    private final RoomClient rooms;
    private final TenantClient tenants;
    private final BillingClient billing;
    private final ReservationService reservations;
    private final PlatformTransactionManager transactionManager;

    @Value("${services.notification.url:http://127.0.0.1:8089}")
    private String notificationServiceUrl = "http://127.0.0.1:8089";

    private final RestTemplate restTemplate = new RestTemplate();

    @PostMapping("/requests/{id}/approve")
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public Object approve(
            @PathVariable Long id,
            @RequestHeader("X-User-Roles") String roles) {
        manager(roles);

        RoomRequest request = roomRequestRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy yêu cầu"));

        if (ReservationService.isRent(request)) {
            return Map.of("success", true, "data", reservations.approveLegacy(id));
        }
        return new TransactionTemplate(transactionManager).execute(status -> approveOtherRequest(id));
    }

    private Object approveOtherRequest(Long id) {
        RoomRequest request = roomRequestRepository.findForReservation(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy yêu cầu"));

        if ("APPROVED".equals(request.getStatus()) && !"CHECKOUT".equals(request.getType())) {
            return Map.of("success", true, "data", id);
        }
        if ("WAITING_ROOMMATES".equals(request.getStatus())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "ROOMMATE".equals(request.getType())
                            ? "Phòng chưa hoàn tất biểu quyết tán thành của các thành viên"
                            : "Phòng chưa hoàn tất biểu quyết trả phòng của các thành viên");
        }
        if ("REJECTED".equals(request.getStatus()) || "CANCELLED".equals(request.getStatus())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Yêu cầu đã bị từ chối hoặc đã hủy");
        }
        if (!"PENDING".equals(request.getStatus())
                && !"ROOMMATES_APPROVED".equals(request.getStatus())
                && !"APPROVED".equals(request.getStatus())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Yêu cầu chưa đủ điều kiện phê duyệt");
        }

        Long roomId = request.getTargetRoomId();
        int months = request.getDurationMonths() == null ? 12 : request.getDurationMonths();
        if (months < 1 || months > 120) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Thời hạn thuê không hợp lệ");
        }

        String type = request.getType();
        if ("TRANSFER".equals(type)) {
            var room = rooms.getRoomById(roomId).getData();
            if ("TRANSFER".equals(type) && request.getContractId() != null) {
                contracts.terminateContract(request.getContractId());
            }
            contracts.createContract(CreateContractRequest.builder()
                    .tenantId(request.getTenantId())
                    .roomId(roomId)
                    .startDate(LocalDate.now())
                    .endDate(LocalDate.now().plusMonths(months))
                    .rentalPrice(room.getBasePrice())
                    .depositAmount(room.getBasePrice())
                    .paymentCycle(1)
                    .build());
        } else if ("CHECKOUT".equals(type)) {
            if (request.getContractId() == null) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Thiếu hợp đồng trả phòng");
            }
            var contract = contractRepository.findForLeave(request.getContractId())
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy hợp đồng"));
            if (!contract.getRoomId().equals(roomId) || !contract.getTenantId().equals(request.getTenantId())) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                        "Yêu cầu không khớp phòng và người đại diện hợp đồng");
            }
            var existing = moveOutSettlementRepository.findByContractId(contract.getId());
            if (existing.isEmpty()) {
                if (contract.getStatus() != ContractStatus.ACTIVE) {
                    throw new ResponseStatusException(HttpStatus.CONFLICT, "Hợp đồng không còn hiệu lực");
                }
                LocalDate date = request.getMoveOutDate() != null ? request.getMoveOutDate() : LocalDate.now();
                boolean forfeit = contract.getEndDate() != null && date.isBefore(contract.getEndDate());
                BigDecimal deposit = contract.getDepositAmount() != null ? contract.getDepositAmount()
                        : BigDecimal.ZERO;
                moveOutSettlementRepository.save(MoveOutSettlement.builder()
                        .contractId(contract.getId()).roomId(roomId).tenantId(contract.getTenantId())
                        .moveOutDate(date).depositAmount(deposit).forfeitDeposit(forfeit)
                        .refundAmount(forfeit ? BigDecimal.ZERO : deposit)
                        .bankAccount(request.getBankAccount()).bankName(request.getBankName())
                        .accountHolder(request.getAccountHolder())
                        .reason(request.getNote()).status("APPROVED").refundStatus("PENDING").build());
            }
        } else if ("RENEW_CONTRACT".equals(type)) {
            if (request.getContractId() == null) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Thiếu hợp đồng gia hạn");
            }
            Long contractId = request.getContractId();
            var current = contracts.getContractById(contractId);
            contracts.renewContract(contractId, RenewContractRequest.builder()
                    .newEndDate(current.getEndDate().plusMonths(months))
                    .build());
        } else if ("ROOMMATE".equals(type)) {
            if ("WAITING_ROOMMATES".equals(request.getStatus())) {
                throw new ResponseStatusException(HttpStatus.CONFLICT,
                        "Phòng chưa hoàn tất biểu quyết tán thành của các thành viên");
            }
            if (!"ROOMMATES_APPROVED".equals(request.getStatus()) && !"PENDING".equals(request.getStatus())) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Yêu cầu ở ghép chưa đủ điều kiện phê duyệt");
            }
            Contract activeContract = resolveActiveRoomContract(request.getContractId(), roomId)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.CONFLICT, "Phòng không còn hợp đồng đang thuê"));
            List<TenantClient.Member> allMembers = fetchMembersSafely();
            Set<Long> residentIds = resolveActiveResidentTenantIds(activeContract, allMembers);
            RoomDto room = fetchRoomSafely(roomId);
            int maxOcc = room != null && room.getMaxOccupants() != null ? room.getMaxOccupants() : 2;
            if (!residentIds.contains(request.getTenantId()) && residentIds.size() >= maxOcc) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Phòng đã đạt số lượng người ở tối đa");
            }
            boolean alreadyMember = allMembers.stream().anyMatch(m ->
                    "ACTIVE".equals(m.status())
                            && Objects.equals(m.roomId(), roomId)
                            && Objects.equals(m.contractId(), activeContract.getId())
                            && Objects.equals(m.tenantId(), request.getTenantId()));
            if (!alreadyMember) {
                Map<String, Object> memberBody = new LinkedHashMap<>();
                memberBody.put("roomId", roomId);
                memberBody.put("tenantId", request.getTenantId());
                memberBody.put("contractId", activeContract.getId());
                memberBody.put("roleInRoom", "MEMBER");
                memberBody.put("status", "ACTIVE");
                memberBody.put("tempResidenceStatus", "NOT_REGISTERED");
                tenants.createMember(memberBody, "ROLE_STAFF");
            }
            RoomRequest approvedReq = request;
            Contract contractSnapshot = activeContract;
            RoomDto roomSnapshot = room;
            CompletableFuture.runAsync(() -> notifyApplicantRoommateOutcome(approvedReq, contractSnapshot, roomSnapshot, true));
        }

        request.setStatus("APPROVED");
        request.setReviewedAt(LocalDateTime.now());
        roomRequestRepository.save(request);

        return Map.of("success", true, "data", id);
    }

    private record SettlementQuote(BigDecimal unpaidRentFee, BigDecimal deductionAmount,
                                   BigDecimal refundAmount, BigDecimal amountDue) {}

    @PostMapping("/settlements/{id}/preview")
    public Object previewSettlement(
            @PathVariable Long id, @RequestBody Map<String, BigDecimal> body,
            @RequestHeader("X-User-Roles") String roles) {
        manager(roles);
        var settlement = findSettlement(id);
        return Map.of("success", true, "data", quote(settlement, settlementContract(settlement), body));
    }

    private MoveOutSettlement findSettlement(Long id) {
        return moveOutSettlementRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy hồ sơ thanh lý"));
    }

    private Contract settlementContract(MoveOutSettlement settlement) {
        return contractRepository.findById(settlement.getContractId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy hợp đồng"));
    }

    private SettlementQuote quote(MoveOutSettlement settlement, Contract contract, Map<String, BigDecimal> body) {
        BigDecimal damage = body.getOrDefault("damageFee", BigDecimal.ZERO);
        BigDecimal utilities = body.getOrDefault("unpaidUtilitiesFee", BigDecimal.ZERO);
        if (damage == null || utilities == null || damage.signum() < 0 || utilities.signum() < 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Số tiền phí không hợp lệ");
        }

        BigDecimal debt = BigDecimal.ZERO;
        for (var invoice : billing.getSettlementInvoices(contract.getTenantId())) {
            if (!contract.getId().equals(invoice.contractId())) continue;
            if ("PARTIAL".equals(invoice.status())) {
                throw new ResponseStatusException(HttpStatus.CONFLICT,
                        "Có hóa đơn đã thanh toán một phần. Cần đối soát số dư trước khi quyết toán.");
            }
            if ("UNPAID".equals(invoice.status()) || "OVERDUE".equals(invoice.status())) {
                debt = debt.add(invoice.totalAmount());
            }
        }

        BigDecimal deposit = settlement.isForfeitDeposit() || settlement.getDepositAmount() == null
                ? BigDecimal.ZERO : settlement.getDepositAmount();
        BigDecimal deduction = debt.add(damage).add(utilities);
        BigDecimal net = deposit.subtract(deduction);
        return new SettlementQuote(debt, deduction, net.max(BigDecimal.ZERO), net.negate().max(BigDecimal.ZERO));
    }

    @PostMapping("/settlements/{id}/complete")
    @Transactional
    public Object settle(
            @PathVariable Long id,
            @RequestBody Map<String, BigDecimal> body,
            @RequestHeader("X-User-Roles") String roles) {
        manager(roles);

        MoveOutSettlement settlement = findSettlement(id);

        if ("COMPLETED".equals(settlement.getRefundStatus())) {
            return Map.of("success", true, "data", id);
        }

        var contract = settlementContract(settlement);
        SettlementQuote quote = quote(settlement, contract, body);
        BigDecimal displayedRefund = body.get("expectedRefundAmount");
        if (displayedRefund != null && displayedRefund.compareTo(quote.refundAmount()) != 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Số tiền hoàn cọc đã thay đổi. Vui lòng kiểm tra lại số tiền trước khi xác nhận.");
        }
        BigDecimal damage = body.getOrDefault("damageFee", BigDecimal.ZERO);
        BigDecimal utilities = body.getOrDefault("unpaidUtilitiesFee", BigDecimal.ZERO);

        for (var member : tenants.getMembers().getData()) {
            if (settlement.getContractId().equals(member.contractId()) && "ACTIVE".equals(member.status())) {
                tenants.updateMember(member.id(), Map.of("status", "MOVED_OUT"), "ROLE_STAFF");
            }
        }
        if (contract.getStatus() != ContractStatus.TERMINATED) {
            contracts.terminateContract(settlement.getContractId());
        }

        settlement.setDamageFee(damage);
        settlement.setUnpaidUtilitiesFee(utilities);
        settlement.setDeductionAmount(quote.deductionAmount());
        settlement.setRefundAmount(quote.refundAmount());
        settlement.setRefundStatus("COMPLETED");
        settlement.setStatus("COMPLETED");
        settlement.setSettledAt(LocalDateTime.now());
        moveOutSettlementRepository.save(settlement);

        return Map.of("success", true, "data", id);
    }

    @PostMapping("/requests/{id}/vote")
    @Transactional
    public Object vote(
            @PathVariable Long id,
            @RequestBody Map<String, Boolean> body,
            @RequestHeader("X-User-Id") Long userId) {
        RoomRequest request = roomRequestRepository.findForReservation(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy yêu cầu"));
        if (!"WAITING_ROOMMATES".equals(request.getStatus())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Yêu cầu không còn ở trạng thái biểu quyết");
        }
        Contract activeContract = resolveActiveRoomContract(request.getContractId(), request.getTargetRoomId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.CONFLICT, "Phòng hiện không có hợp đồng hoạt động"));
        List<TenantClient.Member> allMembers = fetchMembersSafely();
        Set<Long> residentTenantIds = resolveActiveResidentTenantIds(activeContract, allMembers);
        Map<Long, TenantDto> tenantsById = resolveTenantsById();
        boolean isCheckout = "CHECKOUT".equals(request.getType()) || "RETURN".equals(request.getType());
        final Long requestTenantId = request.getTenantId();
        Set<Long> eligibleTenantIds = isCheckout
                ? residentTenantIds.stream()
                        .filter(tid -> !Objects.equals(tid, requestTenantId))
                        .collect(Collectors.toCollection(LinkedHashSet::new))
                : residentTenantIds;
        if (isCheckout && requestTenantId != null) {
            TenantDto holder = tenantsById.get(requestTenantId);
            if (holder != null && Objects.equals(holder.getUserId(), userId)) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                        "Người đại diện tạo đơn trả phòng không cần biểu quyết lại");
            }
        }
        Set<Long> eligibleUserIds = eligibleTenantIds.stream()
                .map(tenantsById::get)
                .filter(Objects::nonNull)
                .map(TenantDto::getUserId)
                .filter(Objects::nonNull)
                .collect(Collectors.toCollection(LinkedHashSet::new));
        if (!eligibleUserIds.isEmpty() && !eligibleUserIds.contains(userId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Chỉ thành viên đang ở trong phòng mới có quyền biểu quyết");
        }

        List<RoomRequestVote> existingVotes = roomRequestVoteRepository.findByRequestId(id);
        if (existingVotes.stream().anyMatch(v -> Objects.equals(v.getUserId(), userId))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Bạn đã biểu quyết cho yêu cầu này rồi");
        }

        Boolean approved = Boolean.TRUE.equals(body.get("approved"));
        RoomRequestVote vote = RoomRequestVote.builder()
                .requestId(id)
                .userId(userId)
                .approved(approved)
                .build();
        roomRequestVoteRepository.saveAndFlush(vote);

        List<RoomRequestVote> allVotes = roomRequestVoteRepository.findByRequestId(id);
        RoomDto room = fetchRoomSafely(request.getTargetRoomId());
        Set<Long> residentSnapshot = new LinkedHashSet<>(residentTenantIds);
        if (!approved) {
            request.setStatus("REJECTED");
            request.setReviewedAt(LocalDateTime.now());
            request = roomRequestRepository.save(request);
            RoomRequest rejectedReq = request;
            if (isCheckout) {
                runAfterCommitOrAsync(() -> notifyCheckoutVoteRejected(rejectedReq, residentSnapshot, userId, room));
            } else {
                runAfterCommitOrAsync(() -> notifyApplicantRoommateOutcome(rejectedReq, activeContract, room, false));
            }
        } else {
            Set<Long> approvedUserIds = allVotes.stream()
                    .filter(v -> Boolean.TRUE.equals(v.getApproved()))
                    .map(RoomRequestVote::getUserId)
                    .filter(Objects::nonNull)
                    .collect(Collectors.toSet());
            boolean unanimous = !eligibleUserIds.isEmpty() && eligibleUserIds.stream().allMatch(approvedUserIds::contains);
            if (unanimous) {
                request.setStatus("ROOMMATES_APPROVED");
                request = roomRequestRepository.save(request);
                RoomRequest readyReq = request;
                if (isCheckout) {
                    runAfterCommitOrAsync(() -> notifyLandlordAndRoomCheckoutApproved(readyReq, residentSnapshot, room));
                } else {
                    runAfterCommitOrAsync(() -> notifyLandlordAndApplicantRoommatesApproved(readyReq, room));
                }
            }
        }
        enrichVoteState(request, allVotes, eligibleTenantIds.size());
        return Map.of("success", true, "data", request);
    }

    @PostMapping("/{id}/sign")
    @Transactional
    public Object sign(@PathVariable Long id) {
        Contract contract = contractRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy hợp đồng"));

        contract.setSignedElectronically(true);
        contract.setSignedAt(LocalDateTime.now());
        contractRepository.save(contract);

        return Map.of("success", true, "data", id);
    }

    @PostMapping("/{id}/confirm-deposit")
    @Transactional
    public Object deposit(@PathVariable Long id, @RequestHeader("X-User-Roles") String roles) {
        manager(roles);

        Contract contract = contractRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy hợp đồng"));

        if (contract.getStatus() != ContractStatus.ACTIVE) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Confirm receipts on the rental request before activating a contract");
        }

        contract.setDepositPaid(true);
        contract.setDepositPaidAt(LocalDateTime.now());
        contractRepository.save(contract);

        return Map.of("success", true, "data", id);
    }

    public record RoomRequestBody(
            String type,
            Long contractId,
            Long tenantId,
            Long targetRoomId,
            Long currentRoomId,
            Integer durationMonths,
            String note,
            Boolean forfeitDeposit,
            String status,
            LocalDateTime reviewedAt,
            LocalDate moveOutDate,
            String bankAccount,
            String bankName,
            String accountHolder) {
    }

    public record SettlementRequestBody(
            Long contractId,
            Long roomId,
            Long tenantId,
            LocalDate moveOutDate,
            BigDecimal originalDeposit,
            BigDecimal depositAmount,
            BigDecimal unpaidUtilitiesFee,
            BigDecimal damageFee,
            String damageDescription,
            BigDecimal deductionAmount,
            BigDecimal refundAmount,
            String bankAccount,
            String bankName,
            String accountHolder,
            String refundStatus,
            LocalDateTime settledAt,
            String reason,
            String status) {
        BigDecimal resolvedDeposit() {
            return originalDeposit != null ? originalDeposit : depositAmount;
        }
    }

    // --- Room Requests CRUD ---

    @GetMapping("/requests")
    public Map<String, Object> listRoomRequests() {
        reservations.expireHolds();
        List<RoomRequest> list = roomRequestRepository.findAll(Sort.by(Sort.Direction.DESC, "id"));
        List<RoomRequestVote> votes = roomRequestVoteRepository.findAll();
        Map<Long, List<RoomRequestVote>> votesByReq = votes.stream()
                .collect(Collectors.groupingBy(RoomRequestVote::getRequestId));
        boolean hasVoteTrackedReq = list.stream().anyMatch(r ->
                "ROOMMATE".equals(r.getType()) || "CHECKOUT".equals(r.getType()) || "RETURN".equals(r.getType()));
        Map<Long, Contract> contractsById = new HashMap<>();
        List<TenantClient.Member> allMembers = List.of();
        if (hasVoteTrackedReq) {
            allMembers = fetchMembersSafely();
            for (Contract c : contractRepository.findByStatus(ContractStatus.ACTIVE)) {
                contractsById.put(c.getId(), c);
            }
        }
        for (RoomRequest req : list) {
            List<RoomRequestVote> reqVotes = votesByReq.getOrDefault(req.getId(), List.of());
            int required = 0;
            if (req.getContractId() != null) {
                Contract c = contractsById.get(req.getContractId());
                if (c != null) {
                    if ("ROOMMATE".equals(req.getType())) {
                        required = resolveActiveResidentTenantIds(c, allMembers).size();
                    } else if ("CHECKOUT".equals(req.getType()) || "RETURN".equals(req.getType())) {
                        required = (int) resolveActiveResidentTenantIds(c, allMembers).stream()
                                .filter(tid -> !Objects.equals(tid, req.getTenantId()))
                                .count();
                    }
                }
            }
            enrichVoteState(req, reqVotes, required);
        }
        return Map.of("success", true, "data", list);
    }

    public record DepositReceiptBody(BigDecimal amount, String receiptReference) {
    }

    @PostMapping("/requests/{id}/approve-deposit")
    public Map<String, Object> approveReservationDeposit(@PathVariable Long id,
            @RequestHeader(value = "X-User-Roles", defaultValue = "") String roles) {
        manager(roles);
        return Map.of("success", true, "data", reservations.approveDeposit(id));
    }

    @PostMapping("/requests/{id}/deposit")
    public Map<String, Object> confirmReservationDeposit(@PathVariable Long id,
            @RequestBody DepositReceiptBody body,
            @RequestHeader(value = "X-User-Roles", defaultValue = "") String roles) {
        manager(roles);
        return Map.of("success", true, "data", reservations.confirmReceipt(id, body.amount(), body.receiptReference()));
    }

    @PostMapping("/requests/{id}/cancel")
    public Map<String, Object> cancelReservation(@PathVariable Long id,
            @RequestHeader(value = "X-User-Roles", defaultValue = "") String roles) {
        manager(roles);
        return Map.of("success", true, "data", reservations.cancel(id));
    }

    @GetMapping("/requests/{id}/receipts")
    public Map<String, Object> reservationReceipts(@PathVariable Long id,
            @RequestHeader(value = "X-User-Roles", defaultValue = "") String roles) {
        manager(roles);
        return Map.of("success", true, "data", reservations.receipts(id));
    }

    @PostMapping("/requests")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public Map<String, Object> createRoomRequest(@RequestBody RoomRequestBody req) {
        if ("RENT".equals(ReservationService.normalizeType(req.type())))
            return createRequest(req);
        return new TransactionTemplate(transactionManager).execute(status -> createRequest(req));
    }

    private Map<String, Object> createRequest(RoomRequestBody req) {
        if (req.type() == null || req.tenantId() == null || req.targetRoomId() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "type, tenantId, and targetRoomId are required");
        }
        String type = ReservationService.normalizeType(req.type());
        Boolean forfeitDeposit = req.forfeitDeposit();
        if ("CHECKOUT".equals(type) || "RETURN".equals(type)) {
            type = "CHECKOUT";
            if (req.contractId() == null)
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Thiếu hợp đồng trả phòng");
            var contract = contractRepository.findForLeave(req.contractId())
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy hợp đồng"));
            if (contract.getStatus() != ContractStatus.ACTIVE || !contract.getRoomId().equals(req.targetRoomId())
                    || !contract.getTenantId().equals(req.tenantId())) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                        "Hợp đồng không khớp người đại diện và phòng đang thuê");
            }
            var existing = roomRequestRepository.findByTenantId(req.tenantId()).stream()
                    .filter(q -> ("CHECKOUT".equals(q.getType()) || "RETURN".equals(q.getType()))
                            && (q.getContractId() != null
                                    ? req.contractId().equals(q.getContractId())
                                    : req.targetRoomId().equals(q.getTargetRoomId()))
                            && !"REJECTED".equals(q.getStatus()) && !"CANCELLED".equals(q.getStatus())
                            && !"COMPLETED".equals(q.getStatus()) && !"SETTLED".equals(q.getStatus()))
                    .findFirst();
            if (existing.isPresent()) {
                throw new ResponseStatusException(HttpStatus.CONFLICT,
                        "Bạn đã có đơn trả phòng đang chờ xử lý cho phòng này. Chỉ được nộp 1 đơn.");
            }
            Set<Long> checkoutTenantIds = resolveActiveResidentTenantIds(contract, fetchMembersSafely());
            if (PersonalLeaveController.hasUnpaidRoomInvoice(billing, contract.getRoomId(), checkoutTenantIds)) {
                throw new ResponseStatusException(HttpStatus.CONFLICT,
                        "Phòng còn hóa đơn chưa thanh toán. Vui lòng thanh toán toàn bộ hóa đơn trước khi trả phòng");
            }
            LocalDate date = req.moveOutDate() != null ? req.moveOutDate() : LocalDate.now();
            forfeitDeposit = contract.getEndDate() != null && date.isBefore(contract.getEndDate());
            Set<Long> otherRoommateTenantIds = checkoutTenantIds.stream()
                    .filter(tid -> !Objects.equals(tid, req.tenantId()))
                    .collect(Collectors.toCollection(LinkedHashSet::new));
            boolean requiresRoommateVote = !otherRoommateTenantIds.isEmpty();
            RoomRequest pendingCheckout = RoomRequest.builder()
                    .type("CHECKOUT")
                    .contractId(req.contractId())
                    .tenantId(req.tenantId())
                    .targetRoomId(req.targetRoomId())
                    .currentRoomId(req.currentRoomId())
                    .durationMonths(req.durationMonths())
                    .note(req.note())
                    .moveOutDate(req.moveOutDate())
                    .bankAccount(req.bankAccount())
                    .bankName(req.bankName())
                    .accountHolder(req.accountHolder())
                    .forfeitDeposit(Boolean.TRUE.equals(forfeitDeposit))
                    .status(requiresRoommateVote ? "WAITING_ROOMMATES" : "PENDING")
                    .build();
            RoomRequest saved = roomRequestRepository.save(pendingCheckout);
            enrichVoteState(saved, List.of(), otherRoommateTenantIds.size());
            RoomDto room = fetchRoomSafely(req.targetRoomId());
            if (requiresRoommateVote) {
                Set<Long> roommateSnapshot = new LinkedHashSet<>(otherRoommateTenantIds);
                runAfterCommitOrAsync(() -> notifyRoommatesCheckoutVote(saved, roommateSnapshot, room));
            } else {
                runAfterCommitOrAsync(() -> notifyLandlordCheckoutReady(saved, room));
            }
            return Map.of("success", true, "data", saved);
        } else if ("ROOMMATE".equals(type)) {
            Contract activeContract = resolveActiveRoomContract(req.contractId(), req.targetRoomId())
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.CONFLICT,
                            "Phòng hiện chưa có người thuê để xin ở ghép"));
            List<TenantClient.Member> allMembers = fetchMembersSafely();
            Set<Long> residentIds = resolveActiveResidentTenantIds(activeContract, allMembers);
            if (residentIds.contains(req.tenantId())) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Bạn đã là thành viên của phòng này");
            }
            boolean hasActiveElsewhere = !contractRepository.findByTenantId(req.tenantId()).stream()
                    .filter(c -> c.getStatus() == ContractStatus.ACTIVE).toList().isEmpty()
                    || allMembers.stream().anyMatch(m -> "ACTIVE".equals(m.status()) && Objects.equals(m.tenantId(), req.tenantId()));
            if (hasActiveElsewhere) {
                throw new ResponseStatusException(HttpStatus.CONFLICT,
                        "Bạn đang có phòng thuê hoạt động, không thể xin ở ghép thêm");
            }
            RoomDto room = fetchRoomSafely(req.targetRoomId());
            int maxOcc = room != null && room.getMaxOccupants() != null ? room.getMaxOccupants() : 2;
            if (residentIds.size() >= maxOcc) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Phòng đã đủ số người tối đa");
            }
            boolean duplicate = roomRequestRepository.findByTenantId(req.tenantId()).stream()
                    .anyMatch(q -> "ROOMMATE".equals(q.getType())
                            && Objects.equals(req.targetRoomId(), q.getTargetRoomId())
                            && ("WAITING_ROOMMATES".equals(q.getStatus())
                                || "ROOMMATES_APPROVED".equals(q.getStatus())
                                || "PENDING".equals(q.getStatus())));
            if (duplicate) {
                throw new ResponseStatusException(HttpStatus.CONFLICT,
                        "Bạn đã gửi yêu cầu xin ở ghép cho phòng này rồi");
            }
            RoomRequest pending = RoomRequest.builder()
                    .type("ROOMMATE")
                    .contractId(activeContract.getId())
                    .tenantId(req.tenantId())
                    .targetRoomId(req.targetRoomId())
                    .currentRoomId(req.currentRoomId())
                    .durationMonths(req.durationMonths())
                    .note(req.note())
                    .forfeitDeposit(false)
                    .status("WAITING_ROOMMATES")
                    .build();
            RoomRequest saved = roomRequestRepository.save(pending);
            enrichVoteState(saved, List.of(), residentIds.size());
            Set<Long> residentSnapshot = new LinkedHashSet<>(residentIds);
            runAfterCommitOrAsync(() -> notifyResidentsNewRoommateRequest(saved, residentSnapshot, room));
            return Map.of("success", true, "data", saved);
        }
        RoomRequest pending = RoomRequest.builder()
                .type(type)
                .contractId("RENT".equals(type) ? null : req.contractId())
                .tenantId(req.tenantId())
                .targetRoomId(req.targetRoomId())
                .currentRoomId(req.currentRoomId())
                .durationMonths(req.durationMonths())
                .note(req.note())
                .moveOutDate(req.moveOutDate()).bankAccount(req.bankAccount()).bankName(req.bankName())
                .accountHolder(req.accountHolder())
                .forfeitDeposit(forfeitDeposit != null ? forfeitDeposit : false)
                .status("RENT".equals(type) ? "PENDING" : req.status() != null ? req.status() : "PENDING")
                .reviewedAt("RENT".equals(type) ? null : req.reviewedAt())
                .build();
        RoomRequest saved = "RENT".equals(type) ? reservations.reserve(pending) : roomRequestRepository.save(pending);
        return Map.of("success", true, "data", saved);
    }

    @PatchMapping("/requests/{id}")
    @Transactional
    public Map<String, Object> updateRoomRequest(
            @PathVariable Long id,
            @RequestBody RoomRequestBody req,
            @RequestHeader("X-User-Roles") String roles) {
        manager(roles);
        RoomRequest existing = roomRequestRepository.findForReservation(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        if (ReservationService.isRent(existing) || "RENT".equals(ReservationService.normalizeType(req.type()))
                || existing.getHoldExpiresAt() != null
                || (existing.getPaidDepositAmount() != null && existing.getPaidDepositAmount().signum() > 0)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Rental reservations must use the deposit or cancellation endpoints");
        }
        if (req.type() != null)
            existing.setType(req.type());
        if (req.contractId() != null)
            existing.setContractId(req.contractId());
        if (req.tenantId() != null)
            existing.setTenantId(req.tenantId());
        if (req.targetRoomId() != null)
            existing.setTargetRoomId(req.targetRoomId());
        if (req.currentRoomId() != null)
            existing.setCurrentRoomId(req.currentRoomId());
        if (req.durationMonths() != null)
            existing.setDurationMonths(req.durationMonths());
        if (req.note() != null)
            existing.setNote(req.note());
        if (req.moveOutDate() != null)
            existing.setMoveOutDate(req.moveOutDate());
        if (req.bankAccount() != null)
            existing.setBankAccount(req.bankAccount());
        if (req.bankName() != null)
            existing.setBankName(req.bankName());
        if (req.accountHolder() != null)
            existing.setAccountHolder(req.accountHolder());
        if (req.forfeitDeposit() != null)
            existing.setForfeitDeposit(req.forfeitDeposit());
        if (req.status() != null)
            existing.setStatus(req.status());
        if (req.reviewedAt() != null)
            existing.setReviewedAt(req.reviewedAt());
        return Map.of("success", true, "data", roomRequestRepository.save(existing));
    }

    @DeleteMapping("/requests/{id}")
    @Transactional
    public Map<String, Object> deleteRoomRequest(
            @PathVariable Long id,
            @RequestHeader("X-User-Roles") String roles) {
        manager(roles);
        RoomRequest existing = roomRequestRepository.findForReservation(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        if (ReservationService.isRent(existing) || existing.getHoldExpiresAt() != null
                || (existing.getPaidDepositAmount() != null && existing.getPaidDepositAmount().signum() > 0)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Reservation and payment history must be retained; cancel the reservation instead");
        }
        roomRequestRepository.deleteById(id);
        return Map.of("success", true, "data", id);
    }

    @PatchMapping("/requests/{id}/tenant-edit")
    @Transactional
    public Map<String, Object> tenantUpdateRoomRequest(
            @PathVariable Long id,
            @RequestBody RoomRequestBody req
    ) {
        RoomRequest existing = roomRequestRepository.findForReservation(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy yêu cầu"));
        if (req.tenantId() != null && !java.util.Objects.equals(existing.getTenantId(), req.tenantId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Bạn không có quyền chỉnh sửa yêu cầu này");
        }
        if (!"PENDING".equals(existing.getStatus()) && !"HOLDING".equals(existing.getStatus())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Chỉ có thể chỉnh sửa yêu cầu đang chờ duyệt");
        }
        if (existing.getPaidDepositAmount() != null && existing.getPaidDepositAmount().signum() > 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Yêu cầu đã có biên nhận đặt cọc, không thể chỉnh sửa");
        }
        if (req.durationMonths() != null) {
            if (req.durationMonths() < 1 || req.durationMonths() > 120) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Thời hạn thuê phải từ 1 đến 120 tháng");
            }
            existing.setDurationMonths(req.durationMonths());
        }
        if (req.note() != null) {
            existing.setNote(req.note());
        }
        return Map.of("success", true, "data", roomRequestRepository.save(existing));
    }

    @DeleteMapping("/requests/{id}/tenant-delete")
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public Map<String, Object> tenantDeleteRoomRequest(
            @PathVariable Long id,
            @RequestParam(required = false) Long tenantId
    ) {
        reservations.deleteUnpaidReservation(id, tenantId);
        return Map.of("success", true, "data", id);
    }

    // --- Move-Out Settlements CRUD ---

    @GetMapping("/settlements")
    public Map<String, Object> listSettlements() {
        return Map.of("success", true, "data", moveOutSettlementRepository.findAll(Sort.by(Sort.Direction.DESC, "id")));
    }

    @PostMapping("/settlements")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Map<String, Object> createSettlement(@RequestBody SettlementRequestBody req) {
        if (req.contractId() == null || req.moveOutDate() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Thiếu hợp đồng hoặc ngày trả phòng");
        }
        var contract = contractRepository.findForLeave(req.contractId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy hợp đồng"));
        if (contract.getStatus() != ContractStatus.ACTIVE)
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Hợp đồng không còn hiệu lực");
        var existing = moveOutSettlementRepository.findByContractId(req.contractId());
        if (existing.isPresent())
            return Map.of("success", true, "data", existing.get());
        BigDecimal deposit = contract.getDepositAmount() != null ? contract.getDepositAmount() : BigDecimal.ZERO;
        boolean forfeit = contract.getEndDate() != null && req.moveOutDate().isBefore(contract.getEndDate());
        MoveOutSettlement saved = moveOutSettlementRepository.save(MoveOutSettlement.builder()
                .contractId(req.contractId())
                .roomId(contract.getRoomId())
                .tenantId(contract.getTenantId())
                .forfeitDeposit(forfeit)
                .moveOutDate(req.moveOutDate())
                .depositAmount(deposit)
                .unpaidUtilitiesFee(req.unpaidUtilitiesFee() != null ? req.unpaidUtilitiesFee() : BigDecimal.ZERO)
                .damageFee(req.damageFee() != null ? req.damageFee() : BigDecimal.ZERO)
                .damageDescription(req.damageDescription())
                .deductionAmount(req.deductionAmount() != null ? req.deductionAmount() : BigDecimal.ZERO)
                .refundAmount(forfeit ? BigDecimal.ZERO : deposit)
                .bankAccount(req.bankAccount())
                .bankName(req.bankName())
                .accountHolder(req.accountHolder())
                .refundStatus(req.refundStatus() != null ? req.refundStatus() : "PENDING")
                .settledAt(req.settledAt())
                .reason(req.reason())
                .status(req.status() != null ? req.status() : "PENDING")
                .build());
        return Map.of("success", true, "data", saved);
    }

    private void manager(String roles) {
        com.rental.contract.config.ManagerAuthorization.requireManager(roles);
    }

    private Optional<Contract> resolveActiveRoomContract(Long contractId, Long roomId) {
        if (contractId != null) {
            Optional<Contract> byId = contractRepository.findById(contractId)
                    .filter(c -> c.getStatus() == ContractStatus.ACTIVE);
            if (byId.isPresent()) return byId;
        }
        if (roomId == null) return Optional.empty();
        return contractRepository.findByRoomId(roomId).stream()
                .filter(c -> c.getStatus() == ContractStatus.ACTIVE)
                .findFirst();
    }

    private List<TenantClient.Member> fetchMembersSafely() {
        try {
            var res = tenants.getMembers();
            return res != null && res.getData() != null ? res.getData() : List.of();
        } catch (Exception ex) {
            log.debug("Failed to fetch room members: {}", ex.getMessage());
            return List.of();
        }
    }

    private Map<Long, TenantDto> resolveTenantsById() {
        try {
            var res = tenants.getTenants();
            if (res == null || res.getData() == null) return Map.of();
            return res.getData().stream()
                    .filter(t -> t.getId() != null)
                    .collect(Collectors.toMap(TenantDto::getId, t -> t, (a, b) -> a));
        } catch (Exception ex) {
            log.debug("Failed to fetch tenants list: {}", ex.getMessage());
            return Map.of();
        }
    }

    private RoomDto fetchRoomSafely(Long roomId) {
        if (roomId == null) return null;
        try {
            var res = rooms.getRoomById(roomId);
            return res != null ? res.getData() : null;
        } catch (Exception ex) {
            log.debug("Failed to fetch room {}: {}", roomId, ex.getMessage());
            return null;
        }
    }

    private Set<Long> resolveActiveResidentTenantIds(Contract activeContract, List<TenantClient.Member> allMembers) {
        Set<Long> ids = new LinkedHashSet<>();
        if (activeContract == null) return ids;
        if (activeContract.getTenantId() != null) {
            ids.add(activeContract.getTenantId());
        }
        if (allMembers != null) {
            for (TenantClient.Member m : allMembers) {
                if ("ACTIVE".equals(m.status())
                        && Objects.equals(activeContract.getId(), m.contractId())
                        && Objects.equals(activeContract.getRoomId(), m.roomId())
                        && m.tenantId() != null) {
                    ids.add(m.tenantId());
                }
            }
        }
        return ids;
    }

    private void enrichVoteState(RoomRequest req, List<RoomRequestVote> votes, int requiredVotes) {
        List<Map<String, Object>> list = votes.stream()
                .map(v -> Map.<String, Object>of(
                        "userId", v.getUserId(),
                        "approved", Boolean.TRUE.equals(v.getApproved())))
                .toList();
        req.setRoommateVotes(list);
        if ("ROOMMATE".equals(req.getType()) || "CHECKOUT".equals(req.getType()) || "RETURN".equals(req.getType())) {
            int approved = (int) votes.stream().filter(v -> Boolean.TRUE.equals(v.getApproved())).count();
            req.setApprovedVotes(approved);
            if (requiredVotes > 0) {
                req.setRequiredVotes(requiredVotes);
            }
        }
    }

    private void runAfterCommitOrAsync(Runnable task) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    CompletableFuture.runAsync(task);
                }
            });
        } else {
            CompletableFuture.runAsync(task);
        }
    }

    private void notifyRoommatesCheckoutVote(RoomRequest request, Set<Long> roommateTenantIds, RoomDto room) {
        Map<Long, TenantDto> tenantsById = resolveTenantsById();
        TenantDto holder = tenantsById.get(request.getTenantId());
        String holderName = holder != null && holder.getFullName() != null
                ? holder.getFullName() : "Người đại diện #" + request.getTenantId();
        String roomLabel = room != null && room.getRoomNumber() != null ? room.getRoomNumber() : "#" + request.getTargetRoomId();
        String housePart = room != null && room.getBoardingHouseName() != null ? " (" + room.getBoardingHouseName() + ")" : "";
        String title = "Yêu cầu biểu quyết trả Phòng " + roomLabel;
        String content = holderName + " đã gửi đơn trả toàn bộ Phòng " + roomLabel + housePart
                + ". Vui lòng mở Cổng Khách Thuê để biểu quyết Đồng ý hoặc Từ chối.";
        for (Long tenantId : roommateTenantIds) {
            TenantDto roommate = tenantsById.get(tenantId);
            if (roommate != null && roommate.getUserId() != null) {
                sendNotification(roommate.getUserId(), title, content, "CHECKOUT_VOTE");
            }
        }
    }

    private void notifyCheckoutVoteRejected(RoomRequest request, Set<Long> residentTenantIds, Long rejectingUserId, RoomDto room) {
        Map<Long, TenantDto> tenantsById = resolveTenantsById();
        RoomDto resolvedRoom = room != null ? room : fetchRoomSafely(request.getTargetRoomId());
        String roomLabel = resolvedRoom != null && resolvedRoom.getRoomNumber() != null
                ? resolvedRoom.getRoomNumber() : "#" + request.getTargetRoomId();
        String rejectorName = tenantsById.values().stream()
                .filter(t -> Objects.equals(t.getUserId(), rejectingUserId))
                .map(TenantDto::getFullName)
                .filter(Objects::nonNull)
                .findFirst()
                .orElse("Một thành viên trong phòng");
        String title = "Đơn trả Phòng " + roomLabel + " bị từ chối biểu quyết";
        String content = rejectorName + " đã từ chối biểu quyết trả phòng nên yêu cầu trả toàn bộ Phòng "
                + roomLabel + " đã bị hủy.";
        for (Long tenantId : residentTenantIds) {
            TenantDto resident = tenantsById.get(tenantId);
            if (resident != null && resident.getUserId() != null && !Objects.equals(resident.getUserId(), rejectingUserId)) {
                sendNotification(resident.getUserId(), title, content, "CHECKOUT_REJECTED");
            }
        }
    }

    private void notifyLandlordAndRoomCheckoutApproved(RoomRequest request, Set<Long> residentTenantIds, RoomDto room) {
        Map<Long, TenantDto> tenantsById = resolveTenantsById();
        RoomDto resolvedRoom = room != null ? room : fetchRoomSafely(request.getTargetRoomId());
        String roomLabel = resolvedRoom != null && resolvedRoom.getRoomNumber() != null
                ? resolvedRoom.getRoomNumber() : "#" + request.getTargetRoomId();
        String housePart = resolvedRoom != null && resolvedRoom.getBoardingHouseName() != null
                ? " (" + resolvedRoom.getBoardingHouseName() + ")" : "";
        if (resolvedRoom != null && resolvedRoom.getBoardingHouseOwnerId() != null) {
            sendNotification(
                    resolvedRoom.getBoardingHouseOwnerId(),
                    "Đơn trả Phòng " + roomLabel + " chờ phê duyệt",
                    "Tất cả thành viên Phòng " + roomLabel + housePart
                            + " đã biểu quyết đồng ý trả phòng. Vui lòng vào Đơn cư dân & đặt cọc để phê duyệt.",
                    "CHECKOUT_APPROVAL"
            );
        }
        String residentTitle = "Phòng " + roomLabel + " đã đồng ý trả phòng";
        String residentContent = "Tất cả thành viên Phòng " + roomLabel
                + " đã biểu quyết đồng ý trả phòng. Đơn đã được chuyển sang quản lý/chủ trọ chờ phê duyệt.";
        for (Long tenantId : residentTenantIds) {
            TenantDto resident = tenantsById.get(tenantId);
            if (resident != null && resident.getUserId() != null) {
                sendNotification(resident.getUserId(), residentTitle, residentContent, "CHECKOUT_APPROVED_BY_ROOM");
            }
        }
    }

    private void notifyLandlordCheckoutReady(RoomRequest request, RoomDto room) {
        RoomDto resolvedRoom = room != null ? room : fetchRoomSafely(request.getTargetRoomId());
        if (resolvedRoom == null || resolvedRoom.getBoardingHouseOwnerId() == null) return;
        String roomLabel = resolvedRoom.getRoomNumber() != null ? resolvedRoom.getRoomNumber() : "#" + request.getTargetRoomId();
        String housePart = resolvedRoom.getBoardingHouseName() != null ? " (" + resolvedRoom.getBoardingHouseName() + ")" : "";
        sendNotification(
                resolvedRoom.getBoardingHouseOwnerId(),
                "Đơn trả Phòng " + roomLabel + " chờ phê duyệt",
                "Người thuê Phòng " + roomLabel + housePart
                        + " đã gửi đơn trả phòng. Vui lòng vào Đơn cư dân & đặt cọc để phê duyệt.",
                "CHECKOUT_APPROVAL"
        );
    }

    private void notifyResidentsNewRoommateRequest(RoomRequest request, Set<Long> residentTenantIds, RoomDto room) {
        Map<Long, TenantDto> tenantsById = resolveTenantsById();
        TenantDto applicant = tenantsById.get(request.getTenantId());
        String applicantName = applicant != null && applicant.getFullName() != null
                ? applicant.getFullName() : "Khách #" + request.getTenantId();
        String roomLabel = room != null && room.getRoomNumber() != null ? room.getRoomNumber() : "#" + request.getTargetRoomId();
        String housePart = room != null && room.getBoardingHouseName() != null ? " (" + room.getBoardingHouseName() + ")" : "";
        String title = "Có người xin vào ở ghép Phòng " + roomLabel;
        String content = applicantName + " muốn xin vào ở ghép Phòng " + roomLabel + housePart
                + ". Vui lòng mở Cổng Khách Thuê để biểu quyết Đồng ý hoặc Từ chối.";
        for (Long tenantId : residentTenantIds) {
            TenantDto resident = tenantsById.get(tenantId);
            if (resident != null && resident.getUserId() != null) {
                sendNotification(resident.getUserId(), title, content, "ROOMMATE_VOTE");
            }
        }
    }

    private void notifyLandlordAndApplicantRoommatesApproved(RoomRequest request, RoomDto room) {
        Map<Long, TenantDto> tenantsById = resolveTenantsById();
        TenantDto applicant = tenantsById.get(request.getTenantId());
        String applicantName = applicant != null && applicant.getFullName() != null
                ? applicant.getFullName() : "Khách #" + request.getTenantId();
        String roomLabel = room != null && room.getRoomNumber() != null ? room.getRoomNumber() : "#" + request.getTargetRoomId();
        if (room != null && room.getBoardingHouseOwnerId() != null) {
            sendNotification(
                    room.getBoardingHouseOwnerId(),
                    "Đơn xin ở ghép Phòng " + roomLabel + " chờ duyệt",
                    "Tất cả thành viên Phòng " + roomLabel + " đã biểu quyết tán thành cho " + applicantName
                            + " vào ở ghép. Vui lòng vào Đơn cư dân & đặt cọc để phê duyệt.",
                    "ROOMMATE_APPROVAL"
            );
        }
        if (applicant != null && applicant.getUserId() != null) {
            sendNotification(
                    applicant.getUserId(),
                    "Phòng " + roomLabel + " đã tán thành đơn xin ở ghép",
                    "Tất cả thành viên Phòng " + roomLabel + " đã biểu quyết đồng ý! Đơn của bạn đã được chuyển sang chủ trọ chờ phê duyệt.",
                    "ROOMMATE_VOTE"
            );
        }
    }

    private void notifyApplicantRoommateOutcome(RoomRequest request, Contract contract, RoomDto room, boolean approved) {
        Map<Long, TenantDto> tenantsById = resolveTenantsById();
        TenantDto applicant = tenantsById.get(request.getTenantId());
        if (applicant == null || applicant.getUserId() == null) return;
        RoomDto resolvedRoom = room != null ? room : fetchRoomSafely(request.getTargetRoomId());
        String roomLabel = resolvedRoom != null && resolvedRoom.getRoomNumber() != null
                ? resolvedRoom.getRoomNumber() : "#" + request.getTargetRoomId();
        if (approved) {
            sendNotification(
                    applicant.getUserId(),
                    "Chúc mừng! Bạn đã được duyệt vào ở ghép Phòng " + roomLabel,
                    "Chủ trọ đã phê duyệt yêu cầu ở ghép Phòng " + roomLabel + ". Bạn đã có thể xem giao diện Phòng của bạn ngay bây giờ!",
                    "ROOMMATE_APPROVED"
            );
        } else {
            sendNotification(
                    applicant.getUserId(),
                    "Yêu cầu xin ở ghép Phòng " + roomLabel + " không được chấp thuận",
                    "Thành viên trong phòng hoặc quản lý đã từ chối yêu cầu xin ở ghép Phòng " + roomLabel + ".",
                    "ROOMMATE_REJECTED"
            );
        }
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
