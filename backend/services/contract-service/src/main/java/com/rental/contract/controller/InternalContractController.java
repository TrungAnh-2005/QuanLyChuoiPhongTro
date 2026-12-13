package com.rental.contract.controller;

import com.rental.contract.service.ReservationService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.Map;

@RestController
@RequestMapping("/internal/contracts")
@RequiredArgsConstructor
public class InternalContractController {

    private final ReservationService reservations;

    @GetMapping("/requests/{id}")
    public Map<String, Object> getRequest(@PathVariable Long id) {
        return Map.of("success", true, "data", reservations.getRequest(id));
    }

    public record OnlineDepositConfirmation(BigDecimal amount, String receiptReference) {
    }

    @PostMapping("/requests/{id}/confirm-online-deposit")
    public Map<String, Object> confirmOnlineDeposit(
            @PathVariable Long id,
            @RequestBody OnlineDepositConfirmation body) {
        return Map.of(
                "success", true,
                "data", reservations.confirmReceipt(id, body.amount(), body.receiptReference())
        );
    }
}
