package com.rental.contract.controller;

import com.rental.contract.client.BillingClient;
import com.rental.contract.client.RoomClient;
import com.rental.contract.client.TenantClient;
import com.rental.contract.client.dto.RoomDto;
import com.rental.contract.client.dto.TenantDto;
import com.rental.contract.entity.ContractStatus;
import com.rental.contract.entity.RoomRequest;
import com.rental.contract.repository.ContractRepository;
import com.rental.contract.repository.RoomRequestRepository;
import com.rental.contract.service.ContractService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.stream.Stream;

@Slf4j
@RestController
@RequestMapping("/api/contracts")
public class PersonalLeaveController {
    private static final String TYPE_CONTRACT_TRANSFER = "CONTRACT_TRANSFER";
    private static final String TYPE_CHECKOUT = "CHECKOUT";
    private static final Set<String> CLOSED_CHECKOUT_STATUSES = Set.of("REJECTED", "CANCELLED", "COMPLETED", "SETTLED");

    private final ContractRepository contracts;
    private final ContractService contractService;
    private final TenantClient tenants;
    private final BillingClient billing;
    private final RoomRequestRepository roomRequests;
    private final RoomClient rooms;
    private final boolean testMode;
    private final String notificationServiceUrl;
    private final RestTemplate restTemplate;

    @Autowired
    public PersonalLeaveController(
            ContractRepository contracts,
            ContractService contractService,
            TenantClient tenants,
            BillingClient billing,
            RoomRequestRepository roomRequests,
            RoomClient rooms,
            @Value("${APPLICATION_TEST_MODE:false}") boolean testMode,
            @Value("${services.notification.url:http://127.0.0.1:8089}") String notificationServiceUrl
    ) {
        this.contracts = contracts;
        this.contractService = contractService;
        this.tenants = tenants;
        this.billing = billing;
        this.roomRequests = roomRequests;
        this.rooms = rooms;
        this.testMode = testMode;
        this.notificationServiceUrl = notificationServiceUrl;
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(3000);
        factory.setReadTimeout(10000);
        this.restTemplate = new RestTemplate(factory);
    }

    PersonalLeaveController(
            ContractRepository contracts,
            ContractService contractService,
            TenantClient tenants,
            BillingClient billing,
            RoomRequestRepository roomRequests,
            RoomClient rooms,
            boolean testMode,
            RestTemplate restTemplate
    ) {
        this.contracts = contracts;
        this.contractService = contractService;
        this.tenants = tenants;
        this.billing = billing;
        this.roomRequests = roomRequests;
        this.rooms = rooms;
        this.testMode = testMode;
        this.notificationServiceUrl = "http://127.0.0.1:8089";
        this.restTemplate = restTemplate;
    }

    public record LeaveRequest(Long tenantId, Long successorTenantId, String reason) {}

    public record TransferResponseRequest(Boolean approved, String reason) {}

    public record ForceCheckoutRequest(Long tenantId, String reason, String bankAccount, String bankName, String accountHolder) {}

    @PostMapping("/{id}/leave")
    @Transactional
    public Object leave(@PathVariable Long id, @RequestBody LeaveRequest body,
                        @RequestHeader(value = "X-User-Email", defaultValue = "") String email,
                        @RequestHeader(value = "X-User-Roles", defaultValue = "") String roles) {
        if (body.tenantId() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Thiếu khách thuê rời phòng");
        }
        var tenant = tenants.getTenantById(body.tenantId()).getData();
        boolean manager = roles.contains("ROLE_ADMIN") || roles.contains("ROLE_STAFF");
        if (!manager && !isActingTenant(tenant, email, roles)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Bạn chỉ được rời phòng của mình");
        }
        var contract = contracts.findForLeave(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy hợp đồng"));
        if (contract.getStatus() != ContractStatus.ACTIVE) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Hợp đồng không còn hiệu lực");
        }
        var members = getActiveContractMembers(id, contract.getRoomId());
        var ownMember = members.stream().filter(m -> Objects.equals(m.tenantId(), body.tenantId())).findFirst();
        boolean holder = Objects.equals(contract.getTenantId(), body.tenantId());
        if (!holder && ownMember.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Bạn không phải thành viên phòng này");
        }
        Set<Long> invoiceTenantIds = collectInvoiceTenantIds(contract.getTenantId(), body.tenantId(), members);
        if (hasUnpaidRoomInvoice(billing, contract.getRoomId(), invoiceTenantIds)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Phòng còn hóa đơn chưa thanh toán. Tất cả thành viên phải hoàn tất hóa đơn trước khi rời phòng");
        }
        var remaining = members.stream().filter(m -> !Objects.equals(m.tenantId(), body.tenantId())).toList();
        if (holder && !remaining.isEmpty()) {
            var successor = remaining.stream().filter(m -> Objects.equals(m.tenantId(), body.successorTenantId())).findFirst()
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Vui lòng chọn thành viên tiếp quản hợp đồng"));
            boolean hasPendingTransfer = roomRequests.findByContractIdAndType(id, TYPE_CONTRACT_TRANSFER).stream()
                    .anyMatch(r -> "PENDING".equalsIgnoreCase(r.getStatus()));
            if (hasPendingTransfer) {
                throw new ResponseStatusException(HttpStatus.CONFLICT,
                        "Phòng đang có yêu cầu bàn giao hợp đồng chờ xác nhận.");
            }
            RoomRequest saved = roomRequests.save(RoomRequest.builder()
                    .type(TYPE_CONTRACT_TRANSFER)
                    .contractId(id)
                    .tenantId(body.tenantId())
                    .successorTenantId(successor.tenantId())
                    .targetRoomId(contract.getRoomId())
                    .note(body.reason())
                    .status("PENDING")
                    .build());

            Long roomIdSnapshot = contract.getRoomId();
            Long holderIdSnapshot = body.tenantId();
            Long successorIdSnapshot = successor.tenantId();
            String reasonSnapshot = body.reason();
            runAfterCommit(() -> CompletableFuture.runAsync(() ->
                    notifyTransferRequested(roomIdSnapshot, holderIdSnapshot, successorIdSnapshot, reasonSnapshot)));

            Map<String, Object> response = new LinkedHashMap<>();
            response.put("success", true);
            response.put("data", saved);
            response.put("pendingAcceptance", true);
            response.put("message", "Đã gửi yêu cầu bàn giao hợp đồng, đang chờ bạn cùng phòng đồng ý tiếp nhận.");
            return response;
        } else if (holder) {
            contractService.terminateContract(id);
        }
        ownMember.ifPresent(m -> tenants.updateMember(m.id(), Map.of("status", "MOVED_OUT", "roleInRoom", "MEMBER"), "ROLE_STAFF"));

        Set<Long> remainingResidentTenantIds = new LinkedHashSet<>();
        if (!holder && contract.getTenantId() != null && !Objects.equals(contract.getTenantId(), body.tenantId())) {
            remainingResidentTenantIds.add(contract.getTenantId());
        }
        for (TenantClient.Member m : remaining) {
            if (m.tenantId() != null && !Objects.equals(m.tenantId(), body.tenantId())) {
                remainingResidentTenantIds.add(m.tenantId());
            }
        }
        Long roomIdSnapshot = contract.getRoomId();
        Long leavingTenantIdSnapshot = body.tenantId();
        List<Long> remainingResidentSnapshot = List.copyOf(remainingResidentTenantIds);
        String reasonSnapshot = body.reason();
        boolean contractEndedSnapshot = holder;
        runAfterCommit(() -> CompletableFuture.runAsync(() ->
                notifyMemberLeftRoom(roomIdSnapshot, leavingTenantIdSnapshot, remainingResidentSnapshot, reasonSnapshot, contractEndedSnapshot)));

        return Map.of("success", true, "data", id);
    }

    @PostMapping("/requests/{requestId}/transfer-response")
    @Transactional
    public Object respondToTransfer(
            @PathVariable Long requestId,
            @RequestBody TransferResponseRequest body,
            @RequestHeader(value = "X-User-Email", defaultValue = "") String email,
            @RequestHeader(value = "X-User-Roles", defaultValue = "") String roles
    ) {
        RoomRequest req = roomRequests.findForReservation(requestId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy yêu cầu bàn giao hợp đồng"));
        if (!TYPE_CONTRACT_TRANSFER.equals(req.getType())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Yêu cầu không phải bàn giao hợp đồng");
        }
        if (!"PENDING".equalsIgnoreCase(req.getStatus())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Yêu cầu bàn giao hợp đồng đã được xử lý trước đó");
        }
        TenantDto successorTenant = req.getSuccessorTenantId() != null
                ? tenants.getTenantById(req.getSuccessorTenantId()).getData()
                : null;
        boolean manager = roles.contains("ROLE_ADMIN") || roles.contains("ROLE_STAFF");
        if (!manager && !isActingTenant(successorTenant, email, roles)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Chỉ người được đề nghị tiếp nhận hợp đồng mới có quyền phản hồi");
        }

        boolean approved = Boolean.TRUE.equals(body != null ? body.approved() : null);
        if (approved) {
            var contract = contracts.findForLeave(req.getContractId())
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy hợp đồng"));
            if (contract.getStatus() != ContractStatus.ACTIVE) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Hợp đồng không còn hiệu lực");
            }
            if (!Objects.equals(contract.getTenantId(), req.getTenantId())) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Người đại diện hợp đồng đã thay đổi");
            }
            var members = getActiveContractMembers(req.getContractId(), contract.getRoomId());
            var successorMember = members.stream()
                    .filter(m -> Objects.equals(m.tenantId(), req.getSuccessorTenantId()))
                    .findFirst()
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.CONFLICT,
                            "Người tiếp nhận hiện không còn là thành viên đang ở của phòng"));
            var holderMember = members.stream()
                    .filter(m -> Objects.equals(m.tenantId(), req.getTenantId()))
                    .findFirst();

            Set<Long> invoiceTenantIds = collectInvoiceTenantIds(contract.getTenantId(), req.getSuccessorTenantId(), members);
            if (hasUnpaidRoomInvoice(billing, contract.getRoomId(), invoiceTenantIds)) {
                throw new ResponseStatusException(HttpStatus.CONFLICT,
                        "Phòng còn hóa đơn chưa thanh toán. Vui lòng hoàn tất hóa đơn trước khi bàn giao hợp đồng");
            }

            tenants.updateMember(successorMember.id(), Map.of("roleInRoom", "REPRESENTATIVE"), "ROLE_STAFF");
            contract.setTenantId(successorMember.tenantId());
            contracts.save(contract);
            holderMember.ifPresent(m -> tenants.updateMember(m.id(), Map.of("status", "MOVED_OUT", "roleInRoom", "MEMBER"), "ROLE_STAFF"));

            req.setStatus("APPROVED");
            req.setReviewedAt(LocalDateTime.now());
            RoomRequest saved = roomRequests.save(req);

            Long roomIdSnapshot = contract.getRoomId();
            Long oldHolderIdSnapshot = req.getTenantId();
            Long successorIdSnapshot = req.getSuccessorTenantId();
            List<Long> otherRoommateIds = members.stream()
                    .map(TenantClient.Member::tenantId)
                    .filter(tid -> tid != null && !Objects.equals(tid, oldHolderIdSnapshot) && !Objects.equals(tid, successorIdSnapshot))
                    .distinct()
                    .toList();
            runAfterCommit(() -> CompletableFuture.runAsync(() ->
                    notifyTransferOutcome(roomIdSnapshot, oldHolderIdSnapshot, successorIdSnapshot, otherRoommateIds, true, null)));

            Map<String, Object> response = new LinkedHashMap<>();
            response.put("success", true);
            response.put("data", saved);
            response.put("transferred", true);
            return response;
        }

        String declineReason = body != null && body.reason() != null ? body.reason().trim() : "";
        if (!declineReason.isBlank()) {
            String baseNote = req.getNote() != null && !req.getNote().isBlank() ? req.getNote().trim() + " | " : "";
            req.setNote(baseNote + "Từ chối: " + declineReason);
        }
        req.setStatus("REJECTED");
        req.setReviewedAt(LocalDateTime.now());
        RoomRequest saved = roomRequests.save(req);

        Long roomIdSnapshot = req.getTargetRoomId();
        Long oldHolderIdSnapshot = req.getTenantId();
        Long successorIdSnapshot = req.getSuccessorTenantId();
        runAfterCommit(() -> CompletableFuture.runAsync(() ->
                notifyTransferOutcome(roomIdSnapshot, oldHolderIdSnapshot, successorIdSnapshot, List.of(), false, declineReason)));

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("success", true);
        response.put("data", saved);
        response.put("transferred", false);
        return response;
    }

    @PostMapping("/requests/{requestId}/transfer-cancel")
    @Transactional
    public Object cancelTransfer(
            @PathVariable Long requestId,
            @RequestHeader(value = "X-User-Email", defaultValue = "") String email,
            @RequestHeader(value = "X-User-Roles", defaultValue = "") String roles
    ) {
        RoomRequest req = roomRequests.findForReservation(requestId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy yêu cầu bàn giao hợp đồng"));
        if (!TYPE_CONTRACT_TRANSFER.equals(req.getType())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Yêu cầu không phải bàn giao hợp đồng");
        }
        if (!"PENDING".equalsIgnoreCase(req.getStatus())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Chỉ có thể hủy yêu cầu bàn giao đang chờ xác nhận");
        }
        TenantDto holderTenant = req.getTenantId() != null ? tenants.getTenantById(req.getTenantId()).getData() : null;
        boolean manager = roles.contains("ROLE_ADMIN") || roles.contains("ROLE_STAFF");
        if (!manager && !isActingTenant(holderTenant, email, roles)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Bạn không có quyền hủy yêu cầu này");
        }
        req.setStatus("CANCELLED");
        req.setReviewedAt(LocalDateTime.now());
        return Map.of("success", true, "data", roomRequests.save(req));
    }

    @PostMapping("/{id}/force-checkout")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Object forceCheckout(
            @PathVariable Long id,
            @RequestBody ForceCheckoutRequest body,
            @RequestHeader(value = "X-User-Email", defaultValue = "") String email,
            @RequestHeader(value = "X-User-Roles", defaultValue = "") String roles
    ) {
        if (body == null || body.tenantId() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Thiếu thông tin người đại diện hợp đồng");
        }
        var tenant = tenants.getTenantById(body.tenantId()).getData();
        boolean manager = roles.contains("ROLE_ADMIN") || roles.contains("ROLE_STAFF");
        if (!manager && !isActingTenant(tenant, email, roles)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Bạn chỉ được thao tác trên hợp đồng của mình");
        }
        var contract = contracts.findForLeave(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy hợp đồng"));
        if (contract.getStatus() != ContractStatus.ACTIVE) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Hợp đồng không còn hiệu lực");
        }
        if (!Objects.equals(contract.getTenantId(), body.tenantId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Chỉ người đại diện đứng tên hợp đồng mới có quyền cưỡng chế trả phòng");
        }

        var members = getActiveContractMembers(id, contract.getRoomId());
        var remaining = members.stream()
                .filter(m -> m.tenantId() != null && !Objects.equals(m.tenantId(), contract.getTenantId()))
                .toList();
        if (remaining.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Phòng không còn thành viên ở ghép nào khác, bạn có thể rời phòng trực tiếp.");
        }

        Set<Long> invoiceTenantIds = collectInvoiceTenantIds(contract.getTenantId(), body.tenantId(), members);
        if (hasUnpaidRoomInvoice(billing, contract.getRoomId(), invoiceTenantIds)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Phòng còn hóa đơn chưa thanh toán. Vui lòng thanh toán toàn bộ hóa đơn trước khi cưỡng chế trả phòng");
        }

        boolean hasOpenCheckout = roomRequests.findByContractIdAndType(id, TYPE_CHECKOUT).stream()
                .anyMatch(q -> !CLOSED_CHECKOUT_STATUSES.contains(q.getStatus()));
        if (hasOpenCheckout) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Phòng đã có đơn trả phòng đang chờ xử lý cho hợp đồng này.");
        }

        List<RoomRequest> transferRequests = roomRequests.findByContractIdAndType(id, TYPE_CONTRACT_TRANSFER);
        Set<Long> rejectedSuccessorIds = new LinkedHashSet<>();
        for (RoomRequest tr : transferRequests) {
            if ("REJECTED".equalsIgnoreCase(tr.getStatus()) && tr.getSuccessorTenantId() != null) {
                rejectedSuccessorIds.add(tr.getSuccessorTenantId());
            }
        }
        boolean allRejected = remaining.stream().allMatch(m -> rejectedSuccessorIds.contains(m.tenantId()));
        if (!allRejected) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Vui lòng đề nghị bàn giao hợp đồng cho tất cả bạn cùng phòng trước. Chỉ được cưỡng chế trả phòng khi không có thành viên nào đồng ý tiếp nhận.");
        }

        for (RoomRequest tr : transferRequests) {
            if ("PENDING".equalsIgnoreCase(tr.getStatus())) {
                tr.setStatus("CANCELLED");
                tr.setReviewedAt(LocalDateTime.now());
                roomRequests.save(tr);
            }
        }

        LocalDate today = LocalDate.now();
        boolean forfeit = contract.getEndDate() != null && today.isBefore(contract.getEndDate());
        String reasonText = body.reason() != null ? body.reason().trim() : "";
        String note = reasonText.isBlank()
                ? "[Cưỡng chế trả phòng - Không có thành viên tiếp nhận HĐ]"
                : "[Cưỡng chế trả phòng - Không có thành viên tiếp nhận HĐ] " + reasonText;

        RoomRequest savedCheckout = roomRequests.save(RoomRequest.builder()
                .type(TYPE_CHECKOUT)
                .contractId(id)
                .tenantId(contract.getTenantId())
                .targetRoomId(contract.getRoomId())
                .moveOutDate(today)
                .forfeitDeposit(forfeit)
                .bankAccount(body.bankAccount())
                .bankName(body.bankName())
                .accountHolder(body.accountHolder())
                .note(note)
                .status("PENDING")
                .build());

        Long roomIdSnapshot = contract.getRoomId();
        Long holderIdSnapshot = contract.getTenantId();
        List<Long> roommateIds = remaining.stream().map(TenantClient.Member::tenantId).distinct().toList();
        runAfterCommit(() -> CompletableFuture.runAsync(() ->
                notifyForceCheckout(roomIdSnapshot, holderIdSnapshot, roommateIds, reasonText)));

        return Map.of("success", true, "data", savedCheckout);
    }

    private List<TenantClient.Member> getActiveContractMembers(Long contractId, Long roomId) {
        var res = tenants.getMembers();
        if (res == null || res.getData() == null) return List.of();
        return res.getData().stream()
                .filter(m -> Objects.equals(m.contractId(), contractId)
                        && Objects.equals(m.roomId(), roomId)
                        && "ACTIVE".equals(m.status()))
                .toList();
    }

    private Set<Long> collectInvoiceTenantIds(Long contractTenantId, Long actingTenantId, List<TenantClient.Member> members) {
        Set<Long> invoiceTenantIds = new LinkedHashSet<>();
        if (contractTenantId != null) {
            invoiceTenantIds.add(contractTenantId);
        }
        if (actingTenantId != null) {
            invoiceTenantIds.add(actingTenantId);
        }
        if (members != null) {
            members.stream().map(TenantClient.Member::tenantId).filter(Objects::nonNull).forEach(invoiceTenantIds::add);
        }
        return invoiceTenantIds;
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

    private void notifyTransferRequested(Long roomId, Long holderTenantId, Long successorTenantId, String reason) {
        try {
            Map<Long, TenantDto> tenantsById = fetchTenantsById();
            RoomDto room = fetchRoomSafely(roomId);
            String roomLabel = formatRoomLabel(roomId, room);
            String housePart = formatHouseSuffix(room);
            String holderName = formatTenantName(tenantsById.get(holderTenantId), holderTenantId);
            TenantDto successor = tenantsById.get(successorTenantId);
            if (successor == null || successor.getUserId() == null) return;

            String reasonSuffix = (reason != null && !reason.isBlank()) ? " Lý do: \"" + reason.trim() + "\"." : "";
            String title = "Yêu cầu tiếp nhận Hợp đồng " + roomLabel;
            String content = holderName + " muốn rời " + roomLabel + housePart + " và đề nghị bàn giao quyền đại diện Hợp đồng cho bạn."
                    + reasonSuffix + " Vui lòng mở Cổng Khách Thuê để Đồng ý hoặc Từ chối.";
            sendNotification(successor.getUserId(), title, content, "CONTRACT_TRANSFER_REQUEST");
        } catch (Exception ex) {
            log.warn("Failed to send contract transfer request notification: {}", ex.getMessage());
        }
    }

    private void notifyTransferOutcome(Long roomId, Long oldHolderTenantId, Long successorTenantId,
                                       List<Long> otherRoommateIds, boolean accepted, String reason) {
        try {
            Map<Long, TenantDto> tenantsById = fetchTenantsById();
            RoomDto room = fetchRoomSafely(roomId);
            String roomLabel = formatRoomLabel(roomId, room);
            String housePart = formatHouseSuffix(room);
            String oldHolderName = formatTenantName(tenantsById.get(oldHolderTenantId), oldHolderTenantId);
            String successorName = formatTenantName(tenantsById.get(successorTenantId), successorTenantId);
            TenantDto oldHolder = tenantsById.get(oldHolderTenantId);

            if (accepted) {
                if (oldHolder != null && oldHolder.getUserId() != null) {
                    sendNotification(
                            oldHolder.getUserId(),
                            "Bàn giao Hợp đồng " + roomLabel + " thành công",
                            successorName + " đã đồng ý tiếp nhận Hợp đồng " + roomLabel + housePart
                                    + ". Quyền đại diện đã được chuyển giao và bạn đã rời phòng thành công.",
                            "CONTRACT_TRANSFER_ACCEPTED"
                    );
                }
                for (Long roommateId : otherRoommateIds) {
                    TenantDto roommate = tenantsById.get(roommateId);
                    if (roommate != null && roommate.getUserId() != null) {
                        sendNotification(
                                roommate.getUserId(),
                                oldHolderName + " đã rời " + roomLabel + " • Đổi đại diện HĐ",
                                oldHolderName + " đã rời khỏi " + roomLabel + housePart
                                        + " và bàn giao quyền đại diện Hợp đồng cho " + successorName + ".",
                                "CONTRACT_TRANSFER_ACCEPTED"
                        );
                    }
                }
                if (room != null && room.getBoardingHouseOwnerId() != null) {
                    sendNotification(
                            room.getBoardingHouseOwnerId(),
                            oldHolderName + " đã rời " + roomLabel + " • Bàn giao HĐ",
                            oldHolderName + " đã rời khỏi " + roomLabel + housePart
                                    + " và bàn giao quyền đại diện Hợp đồng cho " + successorName + ".",
                            "CONTRACT_TRANSFER_ACCEPTED"
                    );
                }
            } else if (oldHolder != null && oldHolder.getUserId() != null) {
                String reasonPart = (reason != null && !reason.isBlank()) ? " (Lý do: " + reason.trim() + ")" : "";
                sendNotification(
                        oldHolder.getUserId(),
                        "Yêu cầu bàn giao Hợp đồng " + roomLabel + " bị từ chối",
                        successorName + " đã từ chối tiếp nhận Hợp đồng " + roomLabel + housePart + reasonPart
                                + ". Bạn có thể chọn bạn cùng phòng khác hoặc cưỡng chế trả phòng nếu không ai tiếp nhận.",
                        "CONTRACT_TRANSFER_REJECTED"
                );
            }
        } catch (Exception ex) {
            log.warn("Failed to send contract transfer outcome notification: {}", ex.getMessage());
        }
    }

    private void notifyMemberLeftRoom(Long roomId, Long leavingTenantId, List<Long> remainingResidentIds,
                                      String reason, boolean contractEnded) {
        try {
            Map<Long, TenantDto> tenantsById = fetchTenantsById();
            RoomDto room = fetchRoomSafely(roomId);
            String roomLabel = formatRoomLabel(roomId, room);
            String housePart = formatHouseSuffix(room);
            String leavingName = formatTenantName(tenantsById.get(leavingTenantId), leavingTenantId);
            String reasonPart = (reason != null && !reason.isBlank()) ? " (Lý do: " + reason.trim() + ")" : "";
            String title = leavingName + " đã rời khỏi " + roomLabel;

            int remainingCount = remainingResidentIds != null ? remainingResidentIds.size() : 0;
            if (remainingResidentIds != null) {
                String tenantContent = leavingName + " đã rời khỏi " + roomLabel + housePart + reasonPart
                        + ". Phòng hiện còn " + remainingCount + " thành viên đang ở.";
                for (Long residentId : remainingResidentIds) {
                    if (residentId == null || Objects.equals(residentId, leavingTenantId)) continue;
                    TenantDto resident = tenantsById.get(residentId);
                    if (resident != null && resident.getUserId() != null) {
                        sendNotification(resident.getUserId(), title, tenantContent, "MEMBER_LEFT_ROOM");
                    }
                }
            }

            if (room != null && room.getBoardingHouseOwnerId() != null) {
                String staffContent = contractEnded
                        ? leavingName + " (người thuê cuối cùng) đã rời khỏi " + roomLabel + housePart + reasonPart
                                + " và hợp đồng đã kết thúc."
                        : leavingName + " đã dọn ra khỏi " + roomLabel + housePart + reasonPart
                                + ". Hợp đồng vẫn duy trì với " + remainingCount + " thành viên còn lại.";
                sendNotification(room.getBoardingHouseOwnerId(), title, staffContent, "MEMBER_LEFT_ROOM");
            }
        } catch (Exception ex) {
            log.warn("Failed to send member-left-room notification: {}", ex.getMessage());
        }
    }

    private void notifyForceCheckout(Long roomId, Long holderTenantId, List<Long> roommateIds, String reason) {
        try {
            Map<Long, TenantDto> tenantsById = fetchTenantsById();
            RoomDto room = fetchRoomSafely(roomId);
            String roomLabel = formatRoomLabel(roomId, room);
            String housePart = formatHouseSuffix(room);
            String holderName = formatTenantName(tenantsById.get(holderTenantId), holderTenantId);
            String reasonPart = (reason != null && !reason.isBlank()) ? " Lý do: " + reason.trim() + "." : "";

            String tenantTitle = "Cưỡng chế trả " + roomLabel + " (chờ quản lý xử lý)";
            String tenantContent = "Vì không có thành viên nào đồng ý tiếp nhận Hợp đồng, người đại diện " + holderName
                    + " đã gửi yêu cầu cưỡng chế trả toàn bộ " + roomLabel + housePart + "." + reasonPart;
            for (Long roommateId : roommateIds) {
                TenantDto roommate = tenantsById.get(roommateId);
                if (roommate != null && roommate.getUserId() != null) {
                    sendNotification(roommate.getUserId(), tenantTitle, tenantContent, "FORCE_CHECKOUT");
                }
            }

            if (room != null && room.getBoardingHouseOwnerId() != null) {
                String staffTitle = "Yêu cầu cưỡng chế trả " + roomLabel;
                String staffContent = holderName + " đã gửi đơn cưỡng chế trả toàn bộ " + roomLabel + housePart
                        + " do tất cả thành viên ở ghép đều từ chối tiếp nhận Hợp đồng." + reasonPart;
                sendNotification(room.getBoardingHouseOwnerId(), staffTitle, staffContent, "FORCE_CHECKOUT");
            }
        } catch (Exception ex) {
            log.warn("Failed to send force checkout notification: {}", ex.getMessage());
        }
    }

    private Map<Long, TenantDto> fetchTenantsById() {
        Map<Long, TenantDto> result = new HashMap<>();
        try {
            var res = tenants.getTenants();
            if (res != null && res.getData() != null) {
                for (TenantDto t : res.getData()) {
                    if (t != null && t.getId() != null) {
                        result.put(t.getId(), t);
                    }
                }
            }
        } catch (Exception ex) {
            log.debug("Failed to fetch tenants for notification: {}", ex.getMessage());
        }
        return result;
    }

    private RoomDto fetchRoomSafely(Long roomId) {
        if (rooms == null || roomId == null) return null;
        try {
            var res = rooms.getRoomById(roomId);
            return res != null ? res.getData() : null;
        } catch (Exception ex) {
            log.debug("Failed to fetch room {} for notification: {}", roomId, ex.getMessage());
            return null;
        }
    }

    private void sendNotification(Long userId, String title, String content, String type) {
        if (userId == null || restTemplate == null || notificationServiceUrl == null || notificationServiceUrl.isBlank()) {
            return;
        }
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

    private String formatRoomLabel(Long roomId, RoomDto room) {
        if (room != null && room.getRoomNumber() != null && !room.getRoomNumber().isBlank()) {
            return "Phòng " + room.getRoomNumber().trim();
        }
        return "Phòng #" + roomId;
    }

    private String formatHouseSuffix(RoomDto room) {
        if (room != null && room.getBoardingHouseName() != null && !room.getBoardingHouseName().isBlank()) {
            return " (" + room.getBoardingHouseName().trim() + ")";
        }
        return "";
    }

    private String formatTenantName(TenantDto tenant, Long fallbackId) {
        if (tenant != null && tenant.getFullName() != null && !tenant.getFullName().isBlank()) {
            return tenant.getFullName().trim();
        }
        return fallbackId != null ? "Khách #" + fallbackId : "Khách thuê";
    }

    private boolean isActingTenant(TenantDto tenant, String email, String roles) {
        if (tenant == null || tenant.getId() == null) return false;
        if (testMode && "ROLE_TENANT".equals(roles) && "test@rental.local".equals(email)) {
            // The frontend test picker selects the same lowest-ID tenant from this list.
            return tenants.getTenants().getData().stream()
                    .map(TenantDto::getId).filter(Objects::nonNull).min(Long::compareTo)
                    .filter(tenant.getId()::equals).isPresent();
        }
        return tenant.getEmail() != null && tenant.getEmail().equalsIgnoreCase(email);
    }

    static boolean hasUnpaidRoomInvoice(BillingClient billing, Long roomId, Collection<Long> tenantIds) {
        if (billing == null || roomId == null || tenantIds == null || tenantIds.isEmpty()) {
            return false;
        }
        return tenantIds.stream()
                .filter(Objects::nonNull)
                .distinct()
                .flatMap(tid -> {
                    var list = billing.getInvoices(tid);
                    return list == null ? Stream.empty() : list.stream();
                })
                .anyMatch(i -> Objects.equals(i.roomId(), roomId)
                        && !"PAID".equals(i.status())
                        && !"CANCELLED".equals(i.status()));
    }
}
