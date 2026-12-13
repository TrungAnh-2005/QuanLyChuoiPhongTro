package com.rental.contract.client.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class RoomDto {
    private Long id;
    private Long boardingHouseOwnerId;
    private String boardingHouseName;
    private String roomNumber;
    private BigDecimal basePrice;
    private Double area;
    private Integer maxOccupants;
    private String status;
    private Long holdRequestId;
    private java.time.Instant holdExpiresAt;
    private Long maintenanceRequestId;
}
