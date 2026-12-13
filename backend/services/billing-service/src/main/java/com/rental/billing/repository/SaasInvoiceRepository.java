package com.rental.billing.repository;

import com.rental.billing.entity.SaasInvoice;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface SaasInvoiceRepository extends JpaRepository<SaasInvoice, Long> {
    List<SaasInvoice> findByLandlordId(Long landlordId);

    default void deleteOtherUnpaid(Long landlordId, Long keepInvoiceId) {
        if (landlordId == null) return;
        List<SaasInvoice> stale = findByLandlordId(landlordId).stream()
                .filter(inv -> !"PAID".equalsIgnoreCase(inv.getStatus()) && !inv.getId().equals(keepInvoiceId))
                .toList();
        if (!stale.isEmpty()) {
            deleteAll(stale);
        }
    }
}
