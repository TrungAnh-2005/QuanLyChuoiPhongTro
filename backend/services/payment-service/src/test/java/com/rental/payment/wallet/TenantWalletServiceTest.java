package com.rental.payment.wallet;

import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import java.util.Date;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class TenantWalletServiceTest {
    private final WalletTopUpRepository repository = mock(WalletTopUpRepository.class);
    private final WalletSePayClient sePay = mock(WalletSePayClient.class);
    private final TenantWalletService service = new TenantWalletService(repository, sePay);
    private final UUID id = UUID.randomUUID();
    private final WalletTopUp pending = new WalletTopUp(id, 23L, 150000L,
            "NAPABCDEF01234567890123", "MBBank", "0012345", UUID.randomUUID(), Instant.now());

    @Test
    void onlyOwnerCanReconcileAndNoMatchDoesNotCredit() {
        when(repository.findByIdAndUserId(id, 23L)).thenReturn(Optional.of(pending));
        when(sePay.findTransfer(pending)).thenReturn(Optional.empty());
        assertEquals(404, assertThrows(ResponseStatusException.class, () -> service.check(99L, id)).getStatusCode().value());
        verifyNoInteractions(sePay);

        assertEquals("PENDING", service.check(23L, id).status());
        verify(repository, never()).creditIfPending(any(), anyLong(), any(), any());
    }

    @Test
    void matchingBankTransferCreditsOnceAndRepeatUsesRecordedConfirmation() {
        WalletTopUp confirmed = new WalletTopUp(id, 23L, 150000L, pending.getReference(),
                pending.getBank(), pending.getAccountNumber(), pending.getBankAccountId(), pending.getCreatedAt());
        confirmed.confirmedAt = Instant.now();
        when(repository.findByIdAndUserId(id, 23L)).thenReturn(Optional.of(pending), Optional.of(confirmed));
        when(sePay.findTransfer(pending)).thenReturn(Optional.of("sepay-transfer-id"));
        assertEquals("CONFIRMED", service.check(23L, id).status());
        assertEquals(150000L, service.check(23L, id).amount());
        verify(repository, times(1)).creditIfPending(eq(id), eq(23L), eq("sepay-transfer-id"), any());
        verify(sePay, times(1)).findTransfer(pending);
    }

    @Test
    void transferMustMatchAmountRecipientDirectionAndReference() {
        var transfer = new WalletSePayClient.Transfer("provider-id", pending.getBankAccountId().toString(),
                "0012345", "in", new java.math.BigDecimal("150000"), "MB " + pending.getReference());
        assertTrue(transfer.matches(pending));
        assertFalse(new WalletSePayClient.Transfer("provider-id", transfer.bankAccountId(), "0012345", "out",
                transfer.amountIn(), transfer.content()).matches(pending));
        assertFalse(new WalletSePayClient.Transfer("provider-id", transfer.bankAccountId(), "999", "in",
                transfer.amountIn(), transfer.content()).matches(pending));
        assertFalse(new WalletSePayClient.Transfer("provider-id", transfer.bankAccountId(), "0012345", "in",
                new java.math.BigDecimal("149999"), transfer.content()).matches(pending));
        assertFalse(new WalletSePayClient.Transfer("provider-id", transfer.bankAccountId(), "0012345", "in",
                transfer.amountIn(), transfer.content() + "X").matches(pending));
    }

    @Test
    void walletIdentityRequiresAValidSignedTenantToken() {
        byte[] bytes = "unit-tests-only-unit-tests-only-000".getBytes(StandardCharsets.UTF_8);
        var key = Keys.hmacShaKeyFor(bytes);
        var identity = new TenantWalletIdentity(Base64.getEncoder().encodeToString(bytes));

        var expiration = Date.from(Instant.now().plusSeconds(60));
        String tenantToken = Jwts.builder().claim("userId", 23).claim("roles", List.of("ROLE_TENANT"))
                .expiration(expiration).signWith(key).compact();
        String staffToken = Jwts.builder().claim("userId", 23).claim("roles", List.of("ROLE_STAFF"))
                .expiration(expiration).signWith(key).compact();

        assertEquals(23L, identity.requireTenant("Bearer " + tenantToken));
        assertEquals(401, assertThrows(ResponseStatusException.class,
                () -> identity.requireTenant(null)).getStatusCode().value());
        assertEquals(403, assertThrows(ResponseStatusException.class,
                () -> identity.requireTenant("Bearer " + staffToken)).getStatusCode().value());
    }

    @Test
    void creditRefundCreditsBalanceIdempotently() {
        when(repository.findByReference("REF-KN7")).thenReturn(Optional.empty());
        when(repository.balance(51L)).thenReturn(925000L);
        when(repository.save(any(WalletTopUp.class))).thenAnswer(inv -> inv.getArgument(0));

        var first = service.creditRefund(51L, 25000L, "ref-kn7", "INV-202612-0F641D");
        assertFalse(first.duplicate());
        assertEquals("REF-KN7", first.reference());
        assertEquals(25000L, first.refundedAmount());
        assertEquals(925000L, first.balance());
        verify(repository, times(1)).save(any(WalletTopUp.class));

        var savedEntry = WalletTopUp.confirmedRefund(UUID.randomUUID(), 51L, 25000L, "REF-KN7",
                "INV-202612-0F641D", UUID.randomUUID(), Instant.now(), "DISPUTE-REF-KN7");
        when(repository.findByReference("REF-KN7")).thenReturn(Optional.of(savedEntry));

        var second = service.creditRefund(51L, 25000L, "REF-KN7", "INV-202612-0F641D");
        assertTrue(second.duplicate());
        assertEquals(25000L, second.refundedAmount());
        verify(repository, times(1)).save(any(WalletTopUp.class));
    }
}
