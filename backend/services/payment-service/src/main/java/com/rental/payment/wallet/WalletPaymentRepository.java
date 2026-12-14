package com.rental.payment.wallet;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.UUID;

public interface WalletPaymentRepository extends JpaRepository<WalletPayment, UUID> {
    @Query("select coalesce(sum(p.amount), 0) from WalletPayment p where p.userId = :userId")
    long totalSpent(@Param("userId") long userId);

    List<WalletPayment> findTop10ByUserIdOrderByCreatedAtDesc(long userId);

    boolean existsByInvoiceIdAndInvoiceType(Long invoiceId, String invoiceType);
}
