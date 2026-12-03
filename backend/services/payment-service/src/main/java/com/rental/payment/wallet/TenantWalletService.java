package com.rental.payment.wallet;

import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.stream.Stream;

@Service
@RequiredArgsConstructor
class TenantWalletService {
    static final long MAX_AMOUNT = 999_999_999_999L;
    private final WalletTopUpRepository repository;
    private final WalletSePayClient sePay;

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Summary summary(long userId) {
        var topUps = Stream.concat(repository.findByUserIdAndConfirmedAtIsNullOrderByCreatedAtDesc(userId).stream(),
                        repository.findTop10ByUserIdAndConfirmedAtIsNotNullOrderByConfirmedAtDesc(userId).stream())
                .map(TopUp::from).toList();
        return new Summary(repository.balance(userId), sePay.configured(), topUps);
    }

    TopUp create(long userId, long amount) {
        if (amount < 1 || amount > MAX_AMOUNT) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Số tiền nạp phải là số nguyên VND hợp lệ.");
        }
        var recipient = sePay.recipient();
        String reference = "NAP" + UUID.randomUUID().toString().replace("-", "").substring(0, 20).toUpperCase(Locale.ROOT);
        var topUp = new WalletTopUp(UUID.randomUUID(), userId, amount, reference,
                recipient.bank(), recipient.accountNumber(), recipient.bankAccountId(), Instant.now());
        return TopUp.from(repository.save(topUp));
    }

    TopUp check(long userId, UUID id) {
        var topUp = ownedTopUp(userId, id);
        if (topUp.getConfirmedAt() != null) return TopUp.from(topUp);

        var match = sePay.findTransfer(topUp);
        if (match.isPresent()) {
            repository.creditIfPending(id, userId, match.get(), Instant.now());
        }
        return TopUp.from(ownedTopUp(userId, id));
    }

    private WalletTopUp ownedTopUp(long userId, UUID id) {
        return repository.findByIdAndUserId(id, userId).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy yêu cầu nạp tiền."));
    }

    record Summary(long balance, boolean topUpAvailable, List<TopUp> topUps) {}

    record TopUp(UUID id, long amount, String reference, String bank, String accountNumber, Instant createdAt,
                 Instant confirmedAt, String status) {
        static TopUp from(WalletTopUp topUp) {
            var confirmedAt = topUp.getConfirmedAt();
            return new TopUp(topUp.getId(), topUp.getAmount(), topUp.getReference(), topUp.getBank(),
                    topUp.getAccountNumber(), topUp.getCreatedAt(), confirmedAt, confirmedAt == null ? "PENDING" : "CONFIRMED");
        }
    }
}
