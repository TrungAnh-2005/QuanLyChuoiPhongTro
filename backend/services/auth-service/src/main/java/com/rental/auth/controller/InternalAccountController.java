package com.rental.auth.controller;

import com.rental.auth.entity.User;
import com.rental.auth.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/internal/accounts")
@RequiredArgsConstructor
public class InternalAccountController {

    private final UserRepository users;

    @GetMapping("/admins")
    public List<Long> getAdminIds() {
        return users.findByRoles_Name("ROLE_ADMIN").stream()
                .map(User::getId)
                .toList();
    }

    @GetMapping("/{id}/package")
    public Map<String, Object> getPackage(@PathVariable Long id) {
        User user = users.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy tài khoản chủ trọ"));
        String pkg = user.getPackageCode() != null && !user.getPackageCode().isBlank()
                ? user.getPackageCode().toUpperCase()
                : "TRIAL";
        return Map.of(
                "id", user.getId(),
                "packageCode", pkg,
                "maxHousesLimit", user.getMaxHousesLimit() != null ? user.getMaxHousesLimit() : 1
        );
    }

    @PostMapping("/{id}/activate-package")
    @Transactional
    public Map<String, Object> activatePackage(@PathVariable Long id, @RequestBody Map<String, String> body) {
        User user = users.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy tài khoản chủ trọ"));

        String rawPkg = body != null ? body.get("packageCode") : null;
        if (rawPkg == null || rawPkg.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Thiếu mã gói SaaS");
        }

        String pkg = rawPkg.trim().toUpperCase();
        int maxHouses = "BASIC".equals(pkg) ? 2 : ("PRO".equals(pkg) || "ENTERPRISE".equals(pkg)) ? 999 : 1;
        user.setPackageCode(pkg);
        user.setMaxHousesLimit(maxHouses);
        users.save(user);

        return Map.of(
                "success", true,
                "id", user.getId(),
                "packageCode", pkg,
                "maxHousesLimit", user.getMaxHousesLimit()
        );
    }
}
