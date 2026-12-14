package com.rental.contract.controller;

import com.rental.contract.client.BillingClient;
import com.rental.contract.client.RoomClient;
import com.rental.contract.client.TenantClient;
import com.rental.contract.client.dto.RoomDto;
import com.rental.contract.client.dto.TenantDto;
import com.rental.contract.dto.ApiResponse;
import com.rental.contract.entity.Contract;
import com.rental.contract.entity.ContractStatus;
import com.rental.contract.entity.RoomRequest;
import com.rental.contract.repository.ContractRepository;
import com.rental.contract.repository.RoomRequestRepository;
import com.rental.contract.service.ContractService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpEntity;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class PersonalLeaveControllerTest {
    private final ContractRepository repository = mock(ContractRepository.class);
    private final ContractService contracts = mock(ContractService.class);
    private final TenantClient tenants = mock(TenantClient.class);
    private final BillingClient billing = mock(BillingClient.class);
    private final RoomRequestRepository roomRequests = mock(RoomRequestRepository.class);
    private final RoomClient rooms = mock(RoomClient.class);
    private final RestTemplate restTemplate = mock(RestTemplate.class);
    private final PersonalLeaveController controller = new PersonalLeaveController(
            repository, contracts, tenants, billing, roomRequests, rooms, false, restTemplate);
    private Contract contract;

    @BeforeEach
    void setup() {
        contract = Contract.builder().id(10L).roomId(20L).tenantId(1L).status(ContractStatus.ACTIVE).build();
        when(repository.findForLeave(10L)).thenReturn(Optional.of(contract));
        when(tenants.getTenantById(1L)).thenReturn(ApiResponse.success(TenantDto.builder().id(1L).email("owner@test.vn").fullName("Chủ HĐ").build()));
        when(tenants.getTenantById(2L)).thenReturn(ApiResponse.success(TenantDto.builder().id(2L).email("member@test.vn").fullName("Thành Viên 2").build()));
        when(tenants.getMembers()).thenReturn(ApiResponse.success(List.of(
                new TenantClient.Member(101L, 20L, 1L, 10L, "REPRESENTATIVE", "ACTIVE"),
                new TenantClient.Member(102L, 20L, 2L, 10L, "MEMBER", "ACTIVE"))));
        when(billing.getInvoices(anyLong())).thenReturn(List.of());
        when(roomRequests.findByContractIdAndType(anyLong(), anyString())).thenReturn(List.of());
        when(roomRequests.save(any(RoomRequest.class))).thenAnswer(inv -> {
            RoomRequest req = inv.getArgument(0);
            if (req.getId() == null) req.setId(55L);
            return req;
        });
    }

    @Test
    void memberLeavesWithoutTerminatingSharedContract() {
        controller.leave(10L, new PersonalLeaveController.LeaveRequest(2L, null, "Moving"), "member@test.vn", "ROLE_TENANT");
        verify(tenants).updateMember(102L, Map.of("status", "MOVED_OUT", "roleInRoom", "MEMBER"), "ROLE_STAFF");
        verifyNoInteractions(contracts);
        verify(repository, never()).save(any());
        assertEquals(1L, contract.getTenantId());
    }

    @Test
    void testTenantCanLeaveUsingTheGatewayIdentityForTheLowestTenantId() {
        var testController = new PersonalLeaveController(
                repository, contracts, tenants, billing, roomRequests, rooms, true, restTemplate);
        stubTestTenants();

        @SuppressWarnings("unchecked")
        Map<String, Object> res = (Map<String, Object>) testController.leave(
                10L, new PersonalLeaveController.LeaveRequest(1L, 2L, null), "test@rental.local", "ROLE_TENANT");

        assertEquals(true, res.get("pendingAcceptance"));
        assertEquals(1L, contract.getTenantId());
        verify(tenants, never()).updateMember(anyLong(), anyMap(), anyString());
    }

    @Test
    void testIdentityCannotActAsOtherTenants() {
        var testController = new PersonalLeaveController(
                repository, contracts, tenants, billing, roomRequests, rooms, true, restTemplate);
        stubTestTenants();

        var error = assertThrows(ResponseStatusException.class, () -> testController.leave(10L,
                new PersonalLeaveController.LeaveRequest(2L, null, null), "test@rental.local", "ROLE_TENANT"));
        assertEquals(403, error.getStatusCode().value());
        verifyNoInteractions(repository, billing);
    }

    @Test
    void testIdentityDoesNotApplyOutsideTestMode() {
        var error = assertThrows(ResponseStatusException.class, () -> controller.leave(10L,
                new PersonalLeaveController.LeaveRequest(1L, 2L, null), "test@rental.local", "ROLE_TENANT"));
        assertEquals(403, error.getStatusCode().value());
        verifyNoInteractions(repository, billing);
    }

    private void stubTestTenants() {
        when(tenants.getTenants()).thenReturn(ApiResponse.success(List.of(
                TenantDto.builder().id(2L).build(), TenantDto.builder().id(1L).build())));
    }

    @Test
    void holderLeaveCreatesPendingTransferRequestInsteadOfImmediateTransfer() {
        @SuppressWarnings("unchecked")
        Map<String, Object> res = (Map<String, Object>) controller.leave(
                10L, new PersonalLeaveController.LeaveRequest(1L, 2L, "Moving"), "owner@test.vn", "ROLE_TENANT");

        assertEquals(true, res.get("pendingAcceptance"));
        RoomRequest saved = (RoomRequest) res.get("data");
        assertEquals("CONTRACT_TRANSFER", saved.getType());
        assertEquals("PENDING", saved.getStatus());
        assertEquals(1L, saved.getTenantId());
        assertEquals(2L, saved.getSuccessorTenantId());
        assertEquals(1L, contract.getTenantId());
        verify(repository, never()).save(any());
        verify(tenants, never()).updateMember(anyLong(), anyMap(), anyString());
        verifyNoInteractions(contracts);
    }

    @Test
    void successorAcceptsTransferCompletesHandoverAndMovesHolderOut() {
        RoomRequest pending = RoomRequest.builder()
                .id(55L)
                .type("CONTRACT_TRANSFER")
                .contractId(10L)
                .tenantId(1L)
                .successorTenantId(2L)
                .targetRoomId(20L)
                .status("PENDING")
                .build();
        when(roomRequests.findForReservation(55L)).thenReturn(Optional.of(pending));

        @SuppressWarnings("unchecked")
        Map<String, Object> res = (Map<String, Object>) controller.respondToTransfer(
                55L, new PersonalLeaveController.TransferResponseRequest(true, null), "member@test.vn", "ROLE_TENANT");

        assertEquals(true, res.get("transferred"));
        assertEquals("APPROVED", pending.getStatus());
        assertEquals(2L, contract.getTenantId());
        verify(repository).save(contract);
        verify(tenants).updateMember(102L, Map.of("roleInRoom", "REPRESENTATIVE"), "ROLE_STAFF");
        verify(tenants).updateMember(101L, Map.of("status", "MOVED_OUT", "roleInRoom", "MEMBER"), "ROLE_STAFF");
    }

    @Test
    void successorRejectsTransferKeepsHolderAndContractIntact() {
        RoomRequest pending = RoomRequest.builder()
                .id(56L)
                .type("CONTRACT_TRANSFER")
                .contractId(10L)
                .tenantId(1L)
                .successorTenantId(2L)
                .targetRoomId(20L)
                .status("PENDING")
                .build();
        when(roomRequests.findForReservation(56L)).thenReturn(Optional.of(pending));

        @SuppressWarnings("unchecked")
        Map<String, Object> res = (Map<String, Object>) controller.respondToTransfer(
                56L, new PersonalLeaveController.TransferResponseRequest(false, "Sắp chuyển đi"), "member@test.vn", "ROLE_TENANT");

        assertEquals(false, res.get("transferred"));
        assertEquals("REJECTED", pending.getStatus());
        assertTrue(pending.getNote().contains("Sắp chuyển đi"));
        assertEquals(1L, contract.getTenantId());
        verify(repository, never()).save(any());
        verify(tenants, never()).updateMember(anyLong(), anyMap(), anyString());
    }

    @Test
    void forceCheckoutBlockedUntilAllRemainingRoommatesRejectThenCreatesPendingCheckout() {
        when(tenants.getMembers()).thenReturn(ApiResponse.success(List.of(
                new TenantClient.Member(101L, 20L, 1L, 10L, "REPRESENTATIVE", "ACTIVE"),
                new TenantClient.Member(102L, 20L, 2L, 10L, "MEMBER", "ACTIVE"),
                new TenantClient.Member(103L, 20L, 3L, 10L, "MEMBER", "ACTIVE"))));

        List<RoomRequest> transferHistory = new ArrayList<>();
        transferHistory.add(RoomRequest.builder()
                .id(60L).type("CONTRACT_TRANSFER").contractId(10L).tenantId(1L).successorTenantId(2L).status("REJECTED").build());
        when(roomRequests.findByContractIdAndType(10L, "CONTRACT_TRANSFER")).thenReturn(transferHistory);

        var blocked = assertThrows(ResponseStatusException.class, () -> controller.forceCheckout(
                10L, new PersonalLeaveController.ForceCheckoutRequest(1L, "Không ai nhận", null, null, null),
                "owner@test.vn", "ROLE_TENANT"));
        assertEquals(409, blocked.getStatusCode().value());

        transferHistory.add(RoomRequest.builder()
                .id(61L).type("CONTRACT_TRANSFER").contractId(10L).tenantId(1L).successorTenantId(3L).status("REJECTED").build());

        @SuppressWarnings("unchecked")
        Map<String, Object> res = (Map<String, Object>) controller.forceCheckout(
                10L, new PersonalLeaveController.ForceCheckoutRequest(1L, "Không ai nhận", null, null, null),
                "owner@test.vn", "ROLE_TENANT");

        RoomRequest checkout = (RoomRequest) res.get("data");
        assertEquals("CHECKOUT", checkout.getType());
        assertEquals("PENDING", checkout.getStatus());
        assertEquals(10L, checkout.getContractId());
        assertTrue(checkout.getNote().contains("Cưỡng chế trả phòng"));
    }

    @Test
    void holderMustChooseAnActiveSuccessorFromSameContract() {
        var error = assertThrows(ResponseStatusException.class, () -> controller.leave(10L,
                new PersonalLeaveController.LeaveRequest(1L, 99L, null), "owner@test.vn", "ROLE_TENANT"));
        assertEquals(400, error.getStatusCode().value());
        verify(tenants, never()).updateMember(anyLong(), anyMap(), anyString());
    }

    @Test
    void lastOccupantEndsContract() {
        when(tenants.getMembers()).thenReturn(ApiResponse.success(List.of()));
        controller.leave(10L, new PersonalLeaveController.LeaveRequest(1L, null, null), "owner@test.vn", "ROLE_TENANT");
        verify(contracts).terminateContract(10L);
    }

    @Test
    void unpaidInvoiceFromAnyMonthBlocksLeave() {
        when(billing.getInvoices(2L)).thenReturn(List.of(new BillingClient.Invoice(50L, 20L, 2L, "OVERDUE")));
        var error = assertThrows(ResponseStatusException.class, () -> controller.leave(10L,
                new PersonalLeaveController.LeaveRequest(2L, null, null), "member@test.vn", "ROLE_TENANT"));
        assertEquals(409, error.getStatusCode().value());
        verify(tenants, never()).updateMember(anyLong(), anyMap(), anyString());
        verifyNoInteractions(contracts);
    }

    @Test
    void unpaidRoomInvoiceBilledToHolderBlocksRoommateLeave() {
        when(billing.getInvoices(1L)).thenReturn(List.of(new BillingClient.Invoice(99L, 20L, 1L, "UNPAID")));
        when(billing.getInvoices(2L)).thenReturn(List.of());
        var error = assertThrows(ResponseStatusException.class, () -> controller.leave(10L,
                new PersonalLeaveController.LeaveRequest(2L, null, "move out"), "member@test.vn", "ROLE_TENANT"));
        assertEquals(409, error.getStatusCode().value());
        verify(tenants, never()).updateMember(anyLong(), anyMap(), anyString());
        verify(repository, never()).save(any());
        verifyNoInteractions(contracts);
    }

    @Test
    void cannotLeaveOnBehalfOfAnotherTenant() {
        var error = assertThrows(ResponseStatusException.class, () -> controller.leave(10L,
                new PersonalLeaveController.LeaveRequest(1L, 2L, null), "member@test.vn", "ROLE_TENANT"));
        assertEquals(403, error.getStatusCode().value());
        verifyNoInteractions(repository, billing);
    }

    @Test
    @SuppressWarnings("unchecked")
    void memberLeavingNotifiesAllRemainingRoomResidentsAndStaff() {
        when(tenants.getTenantById(3L)).thenReturn(ApiResponse.success(
                TenantDto.builder().id(3L).userId(53L).email("tuan@test.vn").fullName("Tuấn").build()));
        when(tenants.getMembers()).thenReturn(ApiResponse.success(List.of(
                new TenantClient.Member(101L, 20L, 1L, 10L, "REPRESENTATIVE", "ACTIVE"),
                new TenantClient.Member(102L, 20L, 2L, 10L, "MEMBER", "ACTIVE"),
                new TenantClient.Member(103L, 20L, 3L, 10L, "MEMBER", "ACTIVE"))));
        when(tenants.getTenants()).thenReturn(ApiResponse.success(List.of(
                TenantDto.builder().id(1L).userId(51L).fullName("Nhung").build(),
                TenantDto.builder().id(2L).userId(52L).fullName("Ngân").build(),
                TenantDto.builder().id(3L).userId(53L).fullName("Tuấn").build())));
        when(rooms.getRoomById(20L)).thenReturn(ApiResponse.success(
                RoomDto.builder().id(20L).roomNumber("101").boardingHouseName("Trọ TA").boardingHouseOwnerId(47L).build()));

        controller.leave(10L, new PersonalLeaveController.LeaveRequest(3L, null, "Chuyển chỗ làm"), "tuan@test.vn", "ROLE_TENANT");

        ArgumentCaptor<HttpEntity<Map<String, Object>>> entityCaptor = ArgumentCaptor.forClass(HttpEntity.class);
        verify(restTemplate, timeout(2000).times(3))
                .postForObject(endsWith("/api/notifications"), entityCaptor.capture(), eq(Map.class));

        List<Long> notifiedUserIds = entityCaptor.getAllValues().stream()
                .map(HttpEntity::getBody)
                .map(body -> ((Number) body.get("userId")).longValue())
                .toList();
        assertTrue(notifiedUserIds.containsAll(List.of(51L, 52L, 47L)));
        assertFalse(notifiedUserIds.contains(53L));
        assertTrue(entityCaptor.getAllValues().stream()
                .map(HttpEntity::getBody)
                .allMatch(body -> "MEMBER_LEFT_ROOM".equals(body.get("type"))));
    }

    @Test
    @SuppressWarnings("unchecked")
    void transferAcceptedNotifiesOtherRoommatesAndStaffThatOldHolderLeft() {
        RoomRequest pending = RoomRequest.builder()
                .id(70L)
                .type("CONTRACT_TRANSFER")
                .contractId(10L)
                .tenantId(1L)
                .successorTenantId(2L)
                .targetRoomId(20L)
                .status("PENDING")
                .build();
        when(roomRequests.findForReservation(70L)).thenReturn(Optional.of(pending));
        when(tenants.getMembers()).thenReturn(ApiResponse.success(List.of(
                new TenantClient.Member(101L, 20L, 1L, 10L, "REPRESENTATIVE", "ACTIVE"),
                new TenantClient.Member(102L, 20L, 2L, 10L, "MEMBER", "ACTIVE"),
                new TenantClient.Member(103L, 20L, 3L, 10L, "MEMBER", "ACTIVE"))));
        when(tenants.getTenants()).thenReturn(ApiResponse.success(List.of(
                TenantDto.builder().id(1L).userId(51L).fullName("Nhung").build(),
                TenantDto.builder().id(2L).userId(52L).fullName("Ngân").build(),
                TenantDto.builder().id(3L).userId(53L).fullName("Tuấn").build())));
        when(rooms.getRoomById(20L)).thenReturn(ApiResponse.success(
                RoomDto.builder().id(20L).roomNumber("101").boardingHouseName("Trọ TA").boardingHouseOwnerId(47L).build()));

        controller.respondToTransfer(
                70L, new PersonalLeaveController.TransferResponseRequest(true, null), "member@test.vn", "ROLE_TENANT");

        ArgumentCaptor<HttpEntity<Map<String, Object>>> entityCaptor = ArgumentCaptor.forClass(HttpEntity.class);
        verify(restTemplate, timeout(2000).times(3))
                .postForObject(endsWith("/api/notifications"), entityCaptor.capture(), eq(Map.class));

        List<Long> notifiedUserIds = entityCaptor.getAllValues().stream()
                .map(HttpEntity::getBody)
                .map(body -> ((Number) body.get("userId")).longValue())
                .toList();
        assertTrue(notifiedUserIds.containsAll(List.of(51L, 53L, 47L)));
        assertTrue(entityCaptor.getAllValues().stream()
                .map(HttpEntity::getBody)
                .allMatch(body -> "CONTRACT_TRANSFER_ACCEPTED".equals(body.get("type"))));
    }

    @Test
    void nonMemberCannotLeaveEvenWithOwnEmail() {
        when(tenants.getMembers()).thenReturn(ApiResponse.success(List.of()));
        var error = assertThrows(ResponseStatusException.class, () -> controller.leave(10L,
                new PersonalLeaveController.LeaveRequest(2L, null, null), "member@test.vn", "ROLE_TENANT"));
        assertEquals(403, error.getStatusCode().value());
        verifyNoInteractions(contracts, billing);
    }
}
