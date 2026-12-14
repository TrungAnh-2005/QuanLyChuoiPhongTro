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
@Table(name = "tenant_wallet_payments", indexes = {
        @Index(name = "ix_wallet_pay_user_created", columnList = "user_id,created_at"),
        @Index(name = "ix_wallet_pay_invoice", columnList = "invoice_id,invoice_type")
})
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class WalletPayment {
    @Id
    private UUID id;

    @Column(name = "user_id", nullable = false, updatable = false)
    private long userId;

    @Column(nullable = false, updatable = false)
    private long amount;

    @Column(name = "invoice_id", nullable = false, updatable = false)
    private Long invoiceId;

    @Column(name = "invoice_type", nullable = false, updatable = false, length = 20)
    private String invoiceType;

    @Column(name = "invoice_code", updatable = false, length = 64)
    private String invoiceCode;

    @Column(name = "transaction_code", nullable = false, updatable = false, unique = true, length = 64)
    private String transactionCode;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    WalletPayment(UUID id, long userId, long amount, Long invoiceId, String invoiceType,
                  String invoiceCode, String transactionCode, Instant createdAt) {
        this.id = id;
        this.userId = userId;
        this.amount = amount;
        this.invoiceId = invoiceId;
        this.invoiceType = invoiceType;
        this.invoiceCode = invoiceCode;
        this.transactionCode = transactionCode;
        this.createdAt = createdAt;
    }
}
