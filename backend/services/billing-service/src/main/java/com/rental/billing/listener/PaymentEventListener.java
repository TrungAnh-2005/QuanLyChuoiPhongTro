package com.rental.billing.listener;

import com.rental.billing.config.RabbitMQConfig;
import com.rental.billing.dto.event.PaymentEventDTO;
import com.rental.billing.entity.InvoiceStatus;
import com.rental.billing.repository.InvoiceRepository;
import com.rental.billing.repository.SaasInvoiceRepository;
import com.rental.billing.service.InvoiceNotificationDispatcher;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestTemplate;

import java.time.LocalDateTime;
import java.util.Map;

@Slf4j
@Component
@RequiredArgsConstructor
public class PaymentEventListener {

    private final InvoiceRepository invoiceRepository;
    private final SaasInvoiceRepository saasInvoiceRepository;
    private final RestTemplate restTemplate = new RestTemplate();

    @Autowired(required = false)
    private InvoiceNotificationDispatcher notificationDispatcher;

    @Value("${services.auth.url:http://127.0.0.1:8081}")
    private String authServiceUrl;

    @RabbitListener(queues = RabbitMQConfig.QUEUE_BILLING_PAYMENT)
    public void handlePaymentCompleted(PaymentEventDTO event) {
        log.info("[RABBITMQ] Received payment.completed event for invoice ID: {}, type: {}, amount: {}",
                event.getInvoiceId(), event.getInvoiceType(), event.getAmount());

        if ("DEPOSIT".equalsIgnoreCase(event.getInvoiceType())) {
            log.info("[RABBITMQ] Skipping DEPOSIT payment event in billing-service (handled by contract-service), requestId: {}",
                    event.getInvoiceId());
            return;
        }

        if ("SAAS".equalsIgnoreCase(event.getInvoiceType())) {
            saasInvoiceRepository.findById(event.getInvoiceId()).ifPresent(saasInvoice -> {
                saasInvoice.setStatus("PAID");
                saasInvoice.setPaidAt(LocalDateTime.now());
                String methodLabel = event.getPaymentMethod() != null ? event.getPaymentMethod() : "VNPAY";
                if (event.getTransactionCode() != null && !event.getTransactionCode().isBlank()) {
                    methodLabel = methodLabel + " (" + event.getTransactionCode() + ")";
                }
                saasInvoice.setPaymentMethod(methodLabel);
                saasInvoiceRepository.save(saasInvoice);
                saasInvoiceRepository.deleteOtherUnpaid(saasInvoice.getLandlordId(), saasInvoice.getId());
                log.info("[RABBITMQ] Updated SaaS invoice ID: {} to PAID", saasInvoice.getId());

                if (saasInvoice.getLandlordId() != null && saasInvoice.getPackageCode() != null) {
                    try {
                        restTemplate.postForObject(
                                authServiceUrl + "/internal/accounts/" + saasInvoice.getLandlordId() + "/activate-package",
                                Map.of("packageCode", saasInvoice.getPackageCode()),
                                Map.class
                        );
                        log.info("[RABBITMQ] Activated package {} for landlord {}",
                                saasInvoice.getPackageCode(), saasInvoice.getLandlordId());
                    } catch (Exception ex) {
                        log.warn("[RABBITMQ] Failed to activate package {} for landlord {}: {}",
                                saasInvoice.getPackageCode(), saasInvoice.getLandlordId(), ex.getMessage());
                    }
                }
            });
            return;
        }

        invoiceRepository.findById(event.getInvoiceId()).ifPresent(invoice -> {
            boolean wasPaid = invoice.getStatus() == InvoiceStatus.PAID;
            if (event.getAmount() != null && event.getAmount().compareTo(invoice.getTotalAmount()) >= 0) {
                invoice.setStatus(InvoiceStatus.PAID);
            } else {
                invoice.setStatus(InvoiceStatus.PARTIAL);
            }
            if ((invoice.getPaymentMethod() == null || invoice.getPaymentMethod().isBlank()) && event.getPaymentMethod() != null) {
                invoice.setPaymentMethod(event.getPaymentMethod());
            }
            if ((invoice.getTransactionCode() == null || invoice.getTransactionCode().isBlank()) && event.getTransactionCode() != null) {
                invoice.setTransactionCode(event.getTransactionCode());
            }
            if (invoice.getPaidAt() == null) {
                invoice.setPaidAt(event.getPaymentDate() != null ? event.getPaymentDate() : LocalDateTime.now());
            }
            if ((invoice.getPaidByName() == null || invoice.getPaidByName().isBlank())
                    && event.getPayerName() != null && !event.getPayerName().isBlank()) {
                invoice.setPaidByName(event.getPayerName().trim());
            }
            invoiceRepository.save(invoice);
            log.info("[RABBITMQ] Updated invoice ID: {} to status: {}", invoice.getId(), invoice.getStatus());
            if (!wasPaid && invoice.getStatus() == InvoiceStatus.PAID && notificationDispatcher != null) {
                notificationDispatcher.notifyInvoicePaid(invoice);
            }
        });
    }
}
