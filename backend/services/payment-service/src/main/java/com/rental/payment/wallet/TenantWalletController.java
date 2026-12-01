package com.rental.payment.wallet;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.UUID;

@RestController
@RequestMapping("/api/payments/wallet")
@RequiredArgsConstructor
class TenantWalletController {
    private final TenantWalletIdentity identity;
    private final TenantWalletService wallet;

    @GetMapping
    TenantWalletService.Summary summary(@RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authorization) {
        return wallet.summary(identity.requireTenant(authorization));
    }

    @PostMapping("/top-ups")
    @ResponseStatus(HttpStatus.CREATED)
    TenantWalletService.TopUp create(@RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authorization,
                                     @Valid @RequestBody TopUpRequest request) {
        return wallet.create(identity.requireTenant(authorization), request.amount().longValueExact());
    }

    @PostMapping("/top-ups/{id}/check")
    TenantWalletService.TopUp check(@RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authorization,
                                    @PathVariable UUID id) {
        return wallet.check(identity.requireTenant(authorization), id);
    }

    record TopUpRequest(@NotNull @Positive @Max(TenantWalletService.MAX_AMOUNT)
                        @Digits(integer = 12, fraction = 0) BigDecimal amount) {}
}
