package com.rental.payment.wallet;

import com.rental.payment.config.MoMoConfig;
import com.rental.payment.config.VNPayConfig;
import com.rental.payment.entity.PaymentMethod;
import com.rental.payment.service.DepositConfirmationService;
import com.rental.payment.service.VerifiedPaymentRecorder;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

@Service
public class TenantWalletService {
    static final long MAX_AMOUNT = 999_999_999_999L;
    private static final UUID ONLINE_GATEWAY_BANK_ID = new UUID(0L, 0L);
    private static final Pattern WALLET_REF_PATTERN = Pattern.compile("NAP[A-Z0-9]{20}");

    private final WalletTopUpRepository repository;
    private final WalletSePayClient sePay;
    private final VNPayConfig vnPayConfig;
    private final MoMoConfig moMoConfig;
    private final WalletPaymentRepository walletPaymentRepository;
    private final VerifiedPaymentRecorder verifiedPaymentRecorder;
    private final DepositConfirmationService depositConfirmationService;
    private final RestTemplate restTemplate;

    @Value("${services.billing.url:http://127.0.0.1:8086}")
    private String billingServiceUrl = "http://127.0.0.1:8086";

    @Value("${services.tenant.url:http://127.0.0.1:8083}")
    private String tenantServiceUrl = "http://127.0.0.1:8083";

    TenantWalletService(WalletTopUpRepository repository, WalletSePayClient sePay) {
        this(repository, sePay, null, null, null, null, null);
    }

    @Autowired
    public TenantWalletService(WalletTopUpRepository repository,
                               WalletSePayClient sePay,
                               VNPayConfig vnPayConfig,
                               MoMoConfig moMoConfig,
                               WalletPaymentRepository walletPaymentRepository,
                               VerifiedPaymentRecorder verifiedPaymentRecorder,
                               DepositConfirmationService depositConfirmationService) {
        this.repository = repository;
        this.sePay = sePay;
        this.vnPayConfig = vnPayConfig;
        this.moMoConfig = moMoConfig;
        this.walletPaymentRepository = walletPaymentRepository;
        this.verifiedPaymentRecorder = verifiedPaymentRecorder;
        this.depositConfirmationService = depositConfirmationService;
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(5000);
        factory.setReadTimeout(20000);
        this.restTemplate = new RestTemplate(factory);
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Summary summary(long userId) {
        var topUps = Stream.concat(repository.findByUserIdAndConfirmedAtIsNullOrderByCreatedAtDesc(userId).stream(),
                        repository.findTop10ByUserIdAndConfirmedAtIsNotNullOrderByConfirmedAtDesc(userId).stream())
                .map(TopUp::from).toList();
        var payments = walletPaymentRepository != null
                ? walletPaymentRepository.findTop10ByUserIdOrderByCreatedAtDesc(userId).stream()
                        .map(Spend::from).toList()
                : List.<Spend>of();
        boolean sePayReady = sePay != null && sePay.configured();
        boolean vnPayReady = vnPayConfig != null
                && vnPayConfig.getVnpTmnCode() != null && !vnPayConfig.getVnpTmnCode().isBlank()
                && vnPayConfig.getVnpHashSecret() != null && !vnPayConfig.getVnpHashSecret().isBlank();
        boolean moMoReady = moMoConfig != null
                && moMoConfig.getPartnerCode() != null && !moMoConfig.getPartnerCode().isBlank()
                && moMoConfig.getSecretKey() != null && !moMoConfig.getSecretKey().isBlank();
        return new Summary(availableBalance(userId), sePayReady || vnPayReady || moMoReady, topUps, payments);
    }

    private long availableBalance(long userId) {
        long credited = repository.balance(userId);
        long spent = walletPaymentRepository != null ? walletPaymentRepository.totalSpent(userId) : 0L;
        return Math.max(0L, credited - spent);
    }

    @Transactional
    public synchronized WalletPayResult pay(long userId, Long invoiceId, long amount, String rawInvoiceType, String invoiceCode) {
        return pay(userId, invoiceId, amount, rawInvoiceType, invoiceCode, null);
    }

    @Transactional
    public synchronized WalletPayResult pay(long userId, Long invoiceId, long amount, String rawInvoiceType, String invoiceCode, String payerName) {
        if (invoiceId == null || amount < 1 || amount > MAX_AMOUNT) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Thông tin hóa đơn hoặc số tiền thanh toán không hợp lệ.");
        }
        if (walletPaymentRepository == null) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Dịch vụ ví chưa sẵn sàng.");
        }
        String invoiceType = "DEPOSIT".equalsIgnoreCase(rawInvoiceType) ? "DEPOSIT" : "ROOM";
        if (walletPaymentRepository.existsByInvoiceIdAndInvoiceType(invoiceId, invoiceType)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Hóa đơn này đã được thanh toán bằng số dư ví.");
        }
        long currentBalance = availableBalance(userId);
        if (currentBalance < amount) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Số dư tài khoản không đủ để thanh toán.");
        }

        String transactionCode = "WAL-" + UUID.randomUUID().toString().replace("-", "").substring(0, 16).toUpperCase(Locale.ROOT);
        String cleanCode = (invoiceCode != null && !invoiceCode.isBlank()) ? invoiceCode.trim() : ("#" + invoiceId);
        String resolvedPayerName = (payerName != null && !payerName.isBlank()) ? payerName.trim() : resolvePayerName(userId);
        walletPaymentRepository.save(new WalletPayment(
                UUID.randomUUID(),
                userId,
                amount,
                invoiceId,
                invoiceType,
                cleanCode,
                transactionCode,
                Instant.now()
        ));

        try {
            if ("DEPOSIT".equals(invoiceType)) {
                if (depositConfirmationService == null) {
                    throw new IllegalStateException("DepositConfirmationService not configured");
                }
                depositConfirmationService.confirmOnlineDeposit(invoiceId, BigDecimal.valueOf(amount), transactionCode);
            } else {
                HttpHeaders headers = new HttpHeaders();
                headers.setContentType(MediaType.APPLICATION_JSON);
                Map<String, Object> body = new java.util.HashMap<>();
                body.put("paymentMethod", "WALLET");
                body.put("transactionCode", transactionCode);
                body.put("paidByUserId", userId);
                if (resolvedPayerName != null && !resolvedPayerName.isBlank()) {
                    body.put("paidByName", resolvedPayerName);
                }
                HttpEntity<Map<String, Object>> entity = new HttpEntity<>(body, headers);
                restTemplate.postForObject(
                        billingServiceUrl + "/api/invoices/" + invoiceId + "/confirm-payment",
                        entity,
                        Map.class
                );
            }
        } catch (ResponseStatusException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_GATEWAY,
                    "Không thể xác nhận gạch nợ hóa đơn lúc này. Số dư ví chưa bị trừ: " + ex.getMessage(),
                    ex
            );
        }

        if (verifiedPaymentRecorder != null) {
            verifiedPaymentRecorder.record(invoiceId, BigDecimal.valueOf(amount), transactionCode, PaymentMethod.WALLET, invoiceType, resolvedPayerName);
        }

        return new WalletPayResult(transactionCode, amount, currentBalance - amount, invoiceId, invoiceType, cleanCode);
    }

    @Transactional
    public synchronized RefundResult creditRefund(long userId, long amount, String reference, String invoiceCode) {
        if (userId < 1 || amount < 1 || amount > MAX_AMOUNT || reference == null || reference.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Thông tin hoàn tiền không hợp lệ.");
        }
        String normalizedRef = reference.trim().toUpperCase(Locale.ROOT);
        if (normalizedRef.length() > 23) {
            normalizedRef = normalizedRef.substring(0, 23);
        }
        Optional<WalletTopUp> existing = repository.findByReference(normalizedRef);
        if (existing.isPresent()) {
            return new RefundResult(normalizedRef, existing.get().getAmount(), availableBalance(userId), true);
        }
        String accountRef = (invoiceCode != null && !invoiceCode.isBlank()) ? invoiceCode.trim() : "METER-DISPUTE";
        if (accountRef.length() > 32) {
            accountRef = accountRef.substring(0, 32);
        }
        Instant now = Instant.now();
        repository.save(WalletTopUp.confirmedRefund(
                UUID.randomUUID(),
                userId,
                amount,
                normalizedRef,
                accountRef,
                ONLINE_GATEWAY_BANK_ID,
                now,
                "DISPUTE-" + normalizedRef
        ));
        return new RefundResult(normalizedRef, amount, availableBalance(userId), false);
    }

    public String resolvePayerName(Long userId) {
        if (userId == null || tenantServiceUrl == null || tenantServiceUrl.isBlank()) {
            return null;
        }
        try {
            Map<?, ?> res = restTemplate.getForObject(tenantServiceUrl + "/api/tenants", Map.class);
            if (res != null && res.get("data") instanceof List<?> rows) {
                for (Object item : rows) {
                    if (item instanceof Map<?, ?> row) {
                        Object uid = row.get("userId");
                        if (uid != null && String.valueOf(userId).equals(String.valueOf(uid))) {
                            Object fullName = row.get("fullName");
                            if (fullName != null && !String.valueOf(fullName).isBlank()) {
                                return String.valueOf(fullName).trim();
                            }
                        }
                    }
                }
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    TopUp create(long userId, long amount) {
        return create(userId, amount, "SEPAY");
    }

    TopUp create(long userId, long amount, String rawMethod) {
        if (amount < 1 || amount > MAX_AMOUNT) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Số tiền nạp phải là số nguyên VND hợp lệ.");
        }
        String method = normalizeMethod(rawMethod);
        String reference = "NAP" + UUID.randomUUID().toString().replace("-", "").substring(0, 20).toUpperCase(Locale.ROOT);
        WalletTopUp topUp;
        if ("VNPAY".equals(method) || "MOMO".equals(method)) {
            topUp = new WalletTopUp(UUID.randomUUID(), userId, amount, reference,
                    method, method, ONLINE_GATEWAY_BANK_ID, Instant.now());
        } else {
            var recipient = sePay.recipient();
            topUp = new WalletTopUp(UUID.randomUUID(), userId, amount, reference,
                    recipient.bank(), recipient.accountNumber(), recipient.bankAccountId(), Instant.now());
        }
        return TopUp.from(repository.save(topUp));
    }

    TopUp check(long userId, UUID id) {
        var topUp = ownedTopUp(userId, id);
        if (topUp.getConfirmedAt() != null) return TopUp.from(topUp);
        if ("VNPAY".equals(topUp.getBank()) || "MOMO".equals(topUp.getBank())) {
            return TopUp.from(topUp);
        }

        var match = sePay.findTransfer(topUp);
        if (match.isPresent()) {
            repository.creditIfPending(id, userId, match.get(), Instant.now());
        }
        return TopUp.from(ownedTopUp(userId, id));
    }

    public Optional<TopUp> confirmOnlineTopUp(String reference, long paidAmount, String providerTransactionId) {
        if (reference == null || reference.isBlank()) {
            return Optional.empty();
        }
        var found = repository.findByReference(reference.trim().toUpperCase(Locale.ROOT));
        if (found.isEmpty()) {
            return Optional.empty();
        }
        var topUp = found.get();
        if (paidAmount < topUp.getAmount()) {
            return Optional.empty();
        }
        if (topUp.getConfirmedAt() == null) {
            repository.creditIfPending(topUp.getId(), topUp.getUserId(), providerTransactionId, Instant.now());
        }
        return repository.findByReference(topUp.getReference()).map(TopUp::from);
    }

    public static Optional<String> extractReference(String orderInfo) {
        if (orderInfo == null || orderInfo.isBlank()) {
            return Optional.empty();
        }
        Matcher matcher = WALLET_REF_PATTERN.matcher(orderInfo.toUpperCase(Locale.ROOT));
        return matcher.find() ? Optional.of(matcher.group()) : Optional.empty();
    }

    public static boolean isWalletOrderInfo(String orderInfo) {
        if (orderInfo == null || orderInfo.isBlank()) {
            return false;
        }
        String upper = orderInfo.toUpperCase(Locale.ROOT);
        return upper.contains("WALLET") || WALLET_REF_PATTERN.matcher(upper).find();
    }

    private static String normalizeMethod(String rawMethod) {
        if (rawMethod == null || rawMethod.isBlank()) {
            return "SEPAY";
        }
        String upper = rawMethod.trim().toUpperCase(Locale.ROOT);
        if ("VNPAY".equals(upper) || "MOMO".equals(upper) || "SEPAY".equals(upper)) {
            return upper;
        }
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Phương thức nạp tiền không hợp lệ: " + rawMethod);
    }

    private WalletTopUp ownedTopUp(long userId, UUID id) {
        return repository.findByIdAndUserId(id, userId).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy yêu cầu nạp tiền."));
    }

    public record Summary(long balance, boolean topUpAvailable, List<TopUp> topUps, List<Spend> payments) {}

    public record Spend(UUID id, long amount, Long invoiceId, String invoiceType, String invoiceCode,
                        String transactionCode, Instant createdAt) {
        static Spend from(WalletPayment payment) {
            return new Spend(
                    payment.getId(),
                    payment.getAmount(),
                    payment.getInvoiceId(),
                    payment.getInvoiceType(),
                    payment.getInvoiceCode(),
                    payment.getTransactionCode(),
                    payment.getCreatedAt()
            );
        }
    }

    public record RefundResult(String reference, long refundedAmount, long balance, boolean duplicate) {}

    public record WalletPayResult(String transactionCode, long paidAmount, long remainingBalance,
                                  Long invoiceId, String invoiceType, String invoiceCode) {}

    public record TopUp(UUID id, long amount, String reference, String bank, String accountNumber, Instant createdAt,
                        Instant confirmedAt, String status, String method) {
        static TopUp from(WalletTopUp topUp) {
            var confirmedAt = topUp.getConfirmedAt();
            String bank = topUp.getBank();
            String method = "REFUND".equals(bank)
                    ? "REFUND"
                    : "VNPAY".equals(bank)
                    ? "VNPAY"
                    : "MOMO".equals(bank) ? "MOMO" : "SEPAY";
            return new TopUp(topUp.getId(), topUp.getAmount(), topUp.getReference(), bank,
                    topUp.getAccountNumber(), topUp.getCreatedAt(), confirmedAt,
                    confirmedAt == null ? "PENDING" : "CONFIRMED", method);
        }
    }
}
