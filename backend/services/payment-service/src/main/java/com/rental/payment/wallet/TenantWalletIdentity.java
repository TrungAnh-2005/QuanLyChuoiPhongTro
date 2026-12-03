package com.rental.payment.wallet;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.JwtParser;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;

@Component
class TenantWalletIdentity {
    private final JwtParser parser;

    TenantWalletIdentity(@Value("${JWT_SECRET_KEY:}") String secret) {
        parser = secret.isBlank() ? null : Jwts.parser().verifyWith(Keys.hmacShaKeyFor(keyBytes(secret))).build();
    }

    long requireTenant(String authorization) {
        // The payment service also has a direct port, so it verifies the signed token itself.
        if (parser == null) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Ví khách thuê chưa được cấu hình xác thực.");
        }
        if (authorization == null || !authorization.startsWith("Bearer ")) throw unauthorized();

        Claims claims;
        long userId;
        try {
            claims = parser.parseSignedClaims(authorization.substring(7).trim()).getPayload();
            userId = Long.parseLong(String.valueOf(claims.get("userId")));
            if (claims.getExpiration() == null || userId <= 0) throw unauthorized();
        } catch (JwtException | IllegalArgumentException error) {
            throw unauthorized();
        }
        if (!(claims.get("roles") instanceof List<?> roles) || !roles.contains("ROLE_TENANT")) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Ví chỉ dành cho tài khoản khách thuê.");
        }
        return userId;
    }

    private static byte[] keyBytes(String secret) {
        try {
            return Base64.getDecoder().decode(secret);
        } catch (IllegalArgumentException ignored) {
            return secret.getBytes(StandardCharsets.UTF_8);
        }
    }

    private static ResponseStatusException unauthorized() {
        return new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Vui lòng đăng nhập để sử dụng ví.");
    }
}
