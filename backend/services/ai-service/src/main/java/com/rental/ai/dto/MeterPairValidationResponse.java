package com.rental.ai.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class MeterPairValidationResponse {

    private Boolean valid;
    private String status;
    private String errorType;
    private Boolean canSwap;
    private String slot;
    private String title;
    private String message;
    private Double elecReading;
    private Double waterReading;
    private Double elecConfidence;
    private Double waterConfidence;
    private String elecNotes;
    private String waterNotes;
}
