package com.rental.payment.wallet;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface WalletTopUpRepository extends JpaRepository<WalletTopUp, UUID> {
    Optional<WalletTopUp> findByIdAndUserId(UUID id, long userId);

    Optional<WalletTopUp> findByReference(String reference);

    List<WalletTopUp> findByUserIdAndConfirmedAtIsNullOrderByCreatedAtDesc(long userId);

    List<WalletTopUp> findTop10ByUserIdAndConfirmedAtIsNotNullOrderByConfirmedAtDesc(long userId);

    @Query("select coalesce(sum(t.amount), 0) from WalletTopUp t where t.userId = :userId and t.confirmedAt is not null")
    long balance(@Param("userId") long userId);

    @Modifying(clearAutomatically = true)
    @Transactional
    @Query("""
            update WalletTopUp t set t.confirmedAt = :confirmedAt, t.providerTransactionId = :transferId
            where t.id = :id and t.userId = :userId and t.confirmedAt is null
            """)
    int creditIfPending(@Param("id") UUID id, @Param("userId") long userId,
                        @Param("transferId") String transferId, @Param("confirmedAt") Instant confirmedAt);
}
