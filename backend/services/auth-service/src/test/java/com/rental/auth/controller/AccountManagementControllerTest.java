package com.rental.auth.controller;

import com.rental.auth.entity.LandlordProfile;
import com.rental.auth.repository.LandlordProfileRepository;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class AccountManagementControllerTest {
    private final LandlordProfileRepository profiles = mock(LandlordProfileRepository.class);
    private final AccountManagementController controller = new AccountManagementController(null, profiles, null, null);

    @Test
    void rejectionPersistsTheReason() {
        LandlordProfile profile = LandlordProfile.builder().id(12L).build();
        when(profiles.findById(12L)).thenReturn(Optional.of(profile));
        when(profiles.save(profile)).thenReturn(profile);

        controller.verify(12L, Map.of("kycStatus", "REJECTED", "rejectionReason", "Ảnh cần chụp lại"));

        assertEquals("REJECTED", profile.getKycStatus());
        assertEquals("Ảnh cần chụp lại", profile.getRejectionReason());
        verify(profiles).save(profile);
    }

    @Test
    void approvalClearsAnEarlierRejectionReason() {
        LandlordProfile profile = LandlordProfile.builder().id(12L)
                .kycStatus("REJECTED").rejectionReason("Ảnh chưa rõ").build();
        when(profiles.findById(12L)).thenReturn(Optional.of(profile));
        when(profiles.save(profile)).thenReturn(profile);

        controller.verify(12L, Map.of("kycStatus", "VERIFIED"));

        assertEquals("VERIFIED", profile.getKycStatus());
        assertNull(profile.getRejectionReason());
        verify(profiles).save(profile);
    }

    @Test
    void rejectionRequiresAReason() {
        assertThrows(ResponseStatusException.class,
                () -> controller.verify(12L, Map.of("kycStatus", "REJECTED")));
        verifyNoInteractions(profiles);
    }
}
