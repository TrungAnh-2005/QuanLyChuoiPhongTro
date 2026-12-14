package com.rental.contract.controller;

import com.rental.contract.client.BillingClient;
import com.rental.contract.client.RoomClient;
import com.rental.contract.client.TenantClient;
import com.rental.contract.client.dto.TenantDto;
import com.rental.contract.dto.ApiResponse;
import com.rental.contract.entity.*;
import com.rental.contract.publisher.ContractEventPublisher;
import com.rental.contract.repository.*;
import com.rental.contract.service.impl.ContractServiceImpl;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class CheckoutWorkflowTest {
    final ContractRepository contracts = mock(ContractRepository.class);
    final MoveOutSettlementRepository settlements = mock(MoveOutSettlementRepository.class);
    final RoomRequestRepository requests = mock(RoomRequestRepository.class);
    final RoomRequestVoteRepository votes = mock(RoomRequestVoteRepository.class);
    final TenantClient tenants = mock(TenantClient.class);
    final RoomClient rooms = mock(RoomClient.class);
    final BillingClient billing = mock(BillingClient.class);
    final ContractEventPublisher events = mock(ContractEventPublisher.class);
    final ContractServiceImpl service = new ContractServiceImpl(contracts, tenants, rooms, events);
    final com.rental.contract.service.ReservationService reservations = mock(com.rental.contract.service.ReservationService.class);
    final ContractWorkflowController controller = new ContractWorkflowController(contracts, settlements, requests, votes, service, rooms, tenants, billing, reservations, new LocalTransactionManager());
    Contract contract;
    RoomRequest request;

    @BeforeEach
    void setup() {
        contract = Contract.builder().id(10L).roomId(101L).tenantId(1L).status(ContractStatus.ACTIVE)
                .endDate(LocalDate.now().minusDays(1)).depositAmount(new BigDecimal("3500000")).build();
        request = RoomRequest.builder().id(20L).type("CHECKOUT").contractId(10L).targetRoomId(101L)
                .tenantId(1L).moveOutDate(LocalDate.now()).bankAccount("123456789").bankName("Bank")
                .accountHolder("Tenant").build();
        when(contracts.findForLeave(10L)).thenReturn(Optional.of(contract));
        when(contracts.findById(10L)).thenReturn(Optional.of(contract));
        when(contracts.save(any())).thenAnswer(call -> call.getArgument(0));
        when(requests.findForReservation(20L)).thenReturn(Optional.of(request));
        when(requests.findById(20L)).thenReturn(Optional.of(request));
        when(settlements.findByContractId(10L)).thenReturn(Optional.empty());
        when(settlements.save(any())).thenAnswer(call -> call.getArgument(0));
        when(tenants.getMembers()).thenReturn(ApiResponse.success(List.of(
                new TenantClient.Member(30L, 101L, 1L, 10L, "REPRESENTATIVE", "ACTIVE"),
                new TenantClient.Member(31L, 101L, 2L, 10L, "MEMBER", "ACTIVE"),
                new TenantClient.Member(32L, 102L, 3L, 11L, "MEMBER", "ACTIVE"))));
    }

    MoveOutSettlement approve() {
        controller.approve(20L, "ROLE_STAFF");
        var saved = ArgumentCaptor.forClass(MoveOutSettlement.class);
        verify(settlements).save(saved.capture());
        return saved.getValue();
    }

    @Test
    void approvalCreatesSettlementUsingTheCorrectRoomContractAndRefundAccount() {
        var settlement = approve();
        assertEquals("APPROVED", request.getStatus());
        assertEquals(10L, settlement.getContractId());
        assertEquals(101L, settlement.getRoomId());
        assertEquals("123456789", settlement.getBankAccount());
        assertEquals(new BigDecimal("3500000"), settlement.getOriginalDeposit());
        assertFalse(settlement.isForfeitDeposit());
        assertEquals(ContractStatus.ACTIVE, contract.getStatus());
        verifyNoInteractions(rooms, events);
    }

    @Test
    void completionEndsContractReleasesRoomAndMovesAllItsMembersOut() {
        var settlement = approve();
        when(settlements.findById(40L)).thenReturn(Optional.of(settlement));
        controller.settle(40L, Map.of("damageFee", new BigDecimal("100000"), "unpaidUtilitiesFee", new BigDecimal("200000")), "ROLE_STAFF");
        assertEquals(ContractStatus.TERMINATED, contract.getStatus());
        assertEquals(new BigDecimal("3200000"), settlement.getRefundAmount());
        assertEquals("COMPLETED", settlement.getRefundStatus());
        verify(rooms).updateRoomStatus(eq(101L), argThat(dto -> "AVAILABLE".equals(dto.getStatus())));
        verify(tenants).updateMember(30L, Map.of("status", "MOVED_OUT"), "ROLE_STAFF");
        verify(tenants).updateMember(31L, Map.of("status", "MOVED_OUT"), "ROLE_STAFF");
        verify(tenants, never()).updateMember(eq(32L), anyMap(), anyString());
    }

    @Test
    void previewAndCompletionUseOnlyDebtFromTheSettlementContract() {
        var settlement = approve();
        when(settlements.findById(40L)).thenReturn(Optional.of(settlement));
        when(billing.getSettlementInvoices(1L)).thenReturn(List.of(
                new BillingClient.SettlementInvoice(10L, "OVERDUE", new BigDecimal("300000")),
                new BillingClient.SettlementInvoice(10L, "PAID", new BigDecimal("100000")),
                new BillingClient.SettlementInvoice(11L, "UNPAID", new BigDecimal("900000"))));
        var json = new com.fasterxml.jackson.databind.ObjectMapper()
                .valueToTree(controller.previewSettlement(40L, Map.of(), "ROLE_STAFF"));
        BigDecimal refund = new BigDecimal(json.path("data").path("refundAmount").asText());
        assertEquals(0, new BigDecimal("3200000").compareTo(refund));
        controller.settle(40L, Map.of("expectedRefundAmount", refund), "ROLE_STAFF");
        assertEquals(0, refund.compareTo(settlement.getRefundAmount()));
        assertEquals(new BigDecimal("300000"), settlement.getDeductionAmount());
    }

    @Test
    void partialInvoicesWithoutBalancesCannotProduceARefundEstimate() {
        var settlement = approve();
        when(settlements.findById(40L)).thenReturn(Optional.of(settlement));
        when(billing.getSettlementInvoices(1L)).thenReturn(List.of(
                new BillingClient.SettlementInvoice(10L, "PARTIAL", new BigDecimal("300000"))));
        assertThrows(ResponseStatusException.class, () -> controller.previewSettlement(40L, Map.of(), "ROLE_STAFF"));
        assertThrows(ResponseStatusException.class, () -> controller.settle(40L, Map.of(), "ROLE_STAFF"));
        assertEquals(ContractStatus.ACTIVE, contract.getStatus());
        verifyNoInteractions(tenants, rooms, events);
    }

    @Test
    void changedRefundIsRejectedBeforeEndingTheContract() {
        var settlement = approve();
        when(settlements.findById(40L)).thenReturn(Optional.of(settlement));
        var conflict = assertThrows(ResponseStatusException.class, () ->
                controller.settle(40L, Map.of("expectedRefundAmount", BigDecimal.ONE), "ROLE_STAFF"));
        assertEquals(org.springframework.http.HttpStatus.CONFLICT, conflict.getStatusCode());
        assertEquals(ContractStatus.ACTIVE, contract.getStatus());
        verifyNoInteractions(tenants, rooms, events);
    }

    @Test
    void earlyCheckoutDoesNotRefundTheForfeitedDeposit() {
        contract.setEndDate(LocalDate.now().plusMonths(2));
        var settlement = approve();
        assertTrue(settlement.isForfeitDeposit());
        when(settlements.findById(40L)).thenReturn(Optional.of(settlement));
        controller.settle(40L, Map.of(), "ROLE_STAFF");
        assertEquals(BigDecimal.ZERO, settlement.getRefundAmount());
    }

    @Test
    void oldApprovedCheckoutCanRecoverItsMissingSettlement() {
        request.setStatus("APPROVED");
        assertNotNull(approve());
    }

    @Test
    void repeatedApprovalDoesNotCreateAnotherSettlement() {
        when(settlements.findByContractId(10L)).thenReturn(Optional.of(MoveOutSettlement.builder().contractId(10L).build()));
        controller.approve(20L, "ROLE_STAFF");
        verify(settlements, never()).save(any());
    }

    @Test
    void wrongRoomCannotBeApproved() {
        request.setTargetRoomId(102L);
        assertThrows(ResponseStatusException.class, () -> controller.approve(20L, "ROLE_STAFF"));
        verify(settlements, never()).save(any());
    }

    @Test
    void tenantCannotApproveOrCompleteCheckout() {
        assertThrows(ResponseStatusException.class, () -> controller.approve(20L, "ROLE_TENANT"));
        assertThrows(ResponseStatusException.class, () -> controller.settle(40L, Map.of(), "ROLE_TENANT"));
        verifyNoInteractions(contracts, settlements, requests, rooms);
    }

    @Test
    void repeatingCompletedSettlementDoesNotTerminateContractAgain() {
        var settlement = MoveOutSettlement.builder().refundStatus("COMPLETED").build();
        when(settlements.findById(40L)).thenReturn(Optional.of(settlement));
        controller.settle(40L, Map.of(), "ROLE_STAFF");
        verifyNoInteractions(contracts, tenants, rooms, events);
    }

    @Test
    void checkoutRequestBlockedWhenRoomHasUnpaidInvoice() {
        when(requests.findByTenantId(1L)).thenReturn(List.of());
        when(billing.getInvoices(1L)).thenReturn(List.of(new BillingClient.Invoice(88L, 101L, 1L, "UNPAID")));
        var body = new ContractWorkflowController.RoomRequestBody(
                "CHECKOUT", 10L, 1L, 101L, null, 12, "Trả phòng", null, null, null,
                LocalDate.now(), "123456789", "Bank", "Tenant");
        var error = assertThrows(ResponseStatusException.class, () -> controller.createRoomRequest(body));
        assertEquals(org.springframework.http.HttpStatus.CONFLICT, error.getStatusCode());
        verify(requests, never()).save(any());
    }

    @Test
    void approvedCheckoutOnPreviousContractSameRoomDoesNotBlockNewContractCheckout() {
        when(requests.findByTenantId(1L)).thenReturn(List.of(
                RoomRequest.builder().id(99L).type("CHECKOUT").contractId(9L).targetRoomId(101L)
                        .tenantId(1L).status("APPROVED").build()
        ));
        when(billing.getInvoices(anyLong())).thenReturn(List.of());
        when(requests.save(any())).thenAnswer(call -> call.getArgument(0));

        var body = new ContractWorkflowController.RoomRequestBody(
                "CHECKOUT", 10L, 1L, 101L, null, 12, "Trả phòng mới", null, null, null,
                LocalDate.now(), "123456789", "Bank", "Tenant");
        var res = controller.createRoomRequest(body);

        assertEquals(true, res.get("success"));
        verify(requests, times(1)).save(any());
    }

    @Test
    void multiOccupantCheckoutStartsWaitingRoommatesAndCannotBeApprovedYet() {
        when(requests.findByTenantId(1L)).thenReturn(List.of());
        when(billing.getInvoices(anyLong())).thenReturn(List.of());
        when(requests.save(any())).thenAnswer(call -> call.getArgument(0));

        var body = new ContractWorkflowController.RoomRequestBody(
                "CHECKOUT", 10L, 1L, 101L, null, 12, "Trả phòng cuối tháng", null, null, null,
                LocalDate.now(), "123456789", "Bank", "Tenant");
        var res = controller.createRoomRequest(body);
        RoomRequest saved = (RoomRequest) res.get("data");

        assertEquals("WAITING_ROOMMATES", saved.getStatus());
        assertEquals(1, saved.getRequiredVotes());
        assertEquals(0, saved.getApprovedVotes());

        request.setStatus("WAITING_ROOMMATES");
        var approveConflict = assertThrows(ResponseStatusException.class,
                () -> controller.approve(20L, "ROLE_STAFF"));
        assertEquals(org.springframework.http.HttpStatus.CONFLICT, approveConflict.getStatusCode());
        verify(settlements, never()).save(any());
    }

    @Test
    void singleRoommateRejectionCancelsCheckoutRequest() {
        request.setStatus("WAITING_ROOMMATES");
        when(tenants.getTenants()).thenReturn(ApiResponse.success(List.of(
                TenantDto.builder().id(1L).userId(100L).fullName("Nhung").build(),
                TenantDto.builder().id(2L).userId(200L).fullName("Tuấn").build()
        )));
        when(votes.findByRequestId(20L)).thenReturn(List.of());
        when(votes.saveAndFlush(any())).thenAnswer(call -> call.getArgument(0));
        when(requests.save(any())).thenAnswer(call -> call.getArgument(0));

        var holderVoteErr = assertThrows(ResponseStatusException.class,
                () -> controller.vote(20L, Map.of("approved", true), 100L));
        assertEquals(org.springframework.http.HttpStatus.FORBIDDEN, holderVoteErr.getStatusCode());

        controller.vote(20L, Map.of("approved", false), 200L);
        assertEquals("REJECTED", request.getStatus());
        assertNotNull(request.getReviewedAt());

        var approveConflict = assertThrows(ResponseStatusException.class,
                () -> controller.approve(20L, "ROLE_STAFF"));
        assertEquals(org.springframework.http.HttpStatus.CONFLICT, approveConflict.getStatusCode());
    }

    @Test
    void unanimousRoommateApprovalMovesCheckoutToRoommatesApproved() {
        request.setStatus("WAITING_ROOMMATES");
        when(tenants.getMembers()).thenReturn(ApiResponse.success(List.of(
                new TenantClient.Member(30L, 101L, 1L, 10L, "REPRESENTATIVE", "ACTIVE"),
                new TenantClient.Member(31L, 101L, 2L, 10L, "MEMBER", "ACTIVE"),
                new TenantClient.Member(32L, 101L, 3L, 10L, "MEMBER", "ACTIVE")
        )));
        when(tenants.getTenants()).thenReturn(ApiResponse.success(List.of(
                TenantDto.builder().id(1L).userId(100L).fullName("Nhung").build(),
                TenantDto.builder().id(2L).userId(200L).fullName("Tuấn").build(),
                TenantDto.builder().id(3L).userId(300L).fullName("Ngân").build()
        )));
        java.util.List<RoomRequestVote> storedVotes = new java.util.ArrayList<>();
        when(votes.findByRequestId(20L)).thenAnswer(call -> new java.util.ArrayList<>(storedVotes));
        when(votes.saveAndFlush(any())).thenAnswer(call -> {
            RoomRequestVote v = call.getArgument(0);
            storedVotes.add(v);
            return v;
        });
        when(requests.save(any())).thenAnswer(call -> call.getArgument(0));

        controller.vote(20L, Map.of("approved", true), 200L);
        assertEquals("WAITING_ROOMMATES", request.getStatus());
        assertEquals(1, request.getApprovedVotes());
        assertEquals(2, request.getRequiredVotes());

        var duplicateVote = assertThrows(ResponseStatusException.class,
                () -> controller.vote(20L, Map.of("approved", true), 200L));
        assertEquals(org.springframework.http.HttpStatus.CONFLICT, duplicateVote.getStatusCode());

        controller.vote(20L, Map.of("approved", true), 300L);
        assertEquals("ROOMMATES_APPROVED", request.getStatus());
        assertEquals(2, request.getApprovedVotes());
        assertEquals(2, request.getRequiredVotes());

        var settlement = approve();
        assertEquals("APPROVED", request.getStatus());
        assertNotNull(settlement);
    }

    @Test
    void soloOccupantCheckoutStartsDirectlyAsPending() {
        when(tenants.getMembers()).thenReturn(ApiResponse.success(List.of(
                new TenantClient.Member(30L, 101L, 1L, 10L, "REPRESENTATIVE", "ACTIVE")
        )));
        when(requests.findByTenantId(1L)).thenReturn(List.of());
        when(billing.getInvoices(anyLong())).thenReturn(List.of());
        when(requests.save(any())).thenAnswer(call -> call.getArgument(0));

        var body = new ContractWorkflowController.RoomRequestBody(
                "CHECKOUT", 10L, 1L, 101L, null, 12, "Trả phòng 1 mình", null, null, null,
                LocalDate.now(), "123456789", "Bank", "Tenant");
        var res = controller.createRoomRequest(body);
        RoomRequest saved = (RoomRequest) res.get("data");

        assertEquals("PENDING", saved.getStatus());
    }
}
