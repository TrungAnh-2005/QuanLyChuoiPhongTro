package com.rental.payment.wallet;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "tenant_wallet_top_ups", indexes =
        @Index(name = "ix_wallet_user_confirmation", columnList = "user_id,confirmed_at"))
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class WalletTopUp {
    @Id
    private UUID id;

    @Column(name = "user_id", nullable = false, updatable = false)
    private long userId;

    @Column(nullable = false, updatable = false)
    private long amount;

    @Column(nullable = false, updatable = false, unique = true, length = 23)
    private String reference;

    @Column(nullable = false, updatable = false, length = 32)
    private String bank;

    @Column(nullable = false, updatable = false, length = 32)
    private String accountNumber;

    @Column(nullable = false, updatable = false)
    private UUID bankAccountId;

    @Column(nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "confirmed_at")
    Instant confirmedAt;

    @Column(unique = true, length = 64)
    private String providerTransactionId;

    WalletTopUp(UUID id, long userId, long amount, String reference, String bank, String accountNumber,
                UUID bankAccountId, Instant createdAt) {
        this.id = id;
        this.userId = userId;
        this.amount = amount;
        this.reference = reference;
        this.bank = bank;
        this.accountNumber = accountNumber;
        this.bankAccountId = bankAccountId;
        this.createdAt = createdAt;
    }

    static WalletTopUp confirmedRefund(UUID id, long userId, long amount, String reference, String accountNumber,
                                     UUID bankAccountId, Instant now, String providerTransactionId) {
        WalletTopUp entry = new WalletTopUp(id, userId, amount, reference, "REFUND", accountNumber, bankAccountId, now);
        entry.confirmedAt = now;
        entry.providerTransactionId = providerTransactionId;
        return entry;
    }
}
