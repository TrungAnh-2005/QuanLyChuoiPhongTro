package com.rental.room.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class DistrictSummaryResponse {
    private String district;
    private int houseCount;
    private int totalRoomsCount;
    private int availableRoomsCount;
    private BigDecimal minPrice;
    private BigDecimal maxPrice;
}
