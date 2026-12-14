package com.rental.ai.service.impl;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.rental.ai.dto.IdCardOcrResponse;
import com.rental.ai.dto.MeterPairValidationResponse;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class AiVisionServiceImplTest {

    private final AiVisionServiceImpl service = new AiVisionServiceImpl(new ObjectMapper());

    @Test
    void parseIdCardResponse_returnsSuccessForValidIdCard() throws Exception {
        String json = """
                {
                  "isIdCard": true,
                  "idNumber": "034205005539",
                  "fullName": "ĐÀM TRUNG ANH",
                  "dateOfBirth": "2005-11-25",
                  "gender": "NAM",
                  "hometown": "Vũ Trung, Kiến Xương, Thái Bình",
                  "permanentAddress": "Thôn 5A, Vũ Trung, Kiến Xương, Thái Bình",
                  "expiryDate": "2030-11-25",
                  "confidenceScore": 0.98,
                  "notes": "Độ nhận diện cao"
                }
                """;

        IdCardOcrResponse res = service.parseIdCardResponse(json);

        assertTrue(Boolean.TRUE.equals(res.getIsSuccess()));
        assertEquals("034205005539", res.getIdNumber());
        assertEquals("ĐÀM TRUNG ANH", res.getFullName());
    }

    @Test
    void parseIdCardResponse_returnsFailureForEmptyNonIdCard() throws Exception {
        String json = """
                {
                  "idNumber": "",
                  "fullName": "",
                  "confidenceScore": 0.0,
                  "notes": "Ảnh không phải là Căn Cước Công Dân"
                }
                """;

        IdCardOcrResponse res = service.parseIdCardResponse(json);

        assertFalse(Boolean.TRUE.equals(res.getIsSuccess()));
        assertEquals("Ảnh không phải là Căn Cước Công Dân", res.getNotes());
    }

    @Test
    void parseIdCardResponse_returnsFailureWhenExplicitlyNotIdCard() throws Exception {
        String json = """
                {
                  "isIdCard": false,
                  "idNumber": "034205005539",
                  "fullName": "ĐÀM TRUNG ANH",
                  "confidenceScore": 0.95,
                  "notes": "Không phải thẻ CCCD"
                }
                """;

        IdCardOcrResponse res = service.parseIdCardResponse(json);

        assertFalse(Boolean.TRUE.equals(res.getIsSuccess()));
    }

    @Test
    void parseIdCardResponse_returnsFailureWhenLowConfidence() throws Exception {
        String json = """
                {
                  "isIdCard": true,
                  "idNumber": "034205005539",
                  "fullName": "ĐÀM TRUNG ANH",
                  "confidenceScore": 0.1,
                  "notes": ""
                }
                """;

        IdCardOcrResponse res = service.parseIdCardResponse(json);

        assertFalse(Boolean.TRUE.equals(res.getIsSuccess()));
        assertFalse(res.getNotes().isBlank());
    }

    @Test
    void parseMeterPairResponse_returnsValidMatchSuccessWithReadings() throws Exception {
        String json = """
                {
                  "status": "MATCH_SUCCESS",
                  "slot": null,
                  "errorMessage": "",
                  "elecReading": 16042.6,
                  "waterReading": 176.4,
                  "elecConfidence": 0.97,
                  "waterConfidence": 0.94,
                  "elecNotes": "Đọc công tơ EMIC 16042.6 kWh",
                  "waterNotes": "Đọc đồng hồ nước 176.4 m³"
                }
                """;

        MeterPairValidationResponse res = service.parseMeterPairResponse(json);

        assertTrue(Boolean.TRUE.equals(res.getValid()));
        assertEquals("MATCH_SUCCESS", res.getStatus());
        assertFalse(Boolean.TRUE.equals(res.getCanSwap()));
        assertEquals(16042.6, res.getElecReading());
        assertEquals(176.4, res.getWaterReading());
        assertEquals("Đọc công tơ EMIC 16042.6 kWh", res.getElecNotes());
        assertEquals("Đọc đồng hồ nước 176.4 m³", res.getWaterNotes());
    }

    @Test
    void parseMeterPairResponse_returnsSwappedMetersWithCanSwapTrue() throws Exception {
        String json = """
                {
                  "status": "SWAPPED_METERS",
                  "errorMessage": "Ô công tơ điện đang chứa ảnh đồng hồ nước và ngược lại"
                }
                """;

        MeterPairValidationResponse res = service.parseMeterPairResponse(json);

        assertFalse(Boolean.TRUE.equals(res.getValid()));
        assertEquals("SWAPPED_METERS", res.getStatus());
        assertEquals("SWAPPED_METERS", res.getErrorType());
        assertTrue(Boolean.TRUE.equals(res.getCanSwap()));
        assertEquals("Gửi Nhầm Ảnh Công Tơ Điện & Nước", res.getTitle());
        assertEquals("Ô công tơ điện đang chứa ảnh đồng hồ nước và ngược lại", res.getMessage());
    }

    @Test
    void parseMeterPairResponse_returnsWaterNotMeterWithWaterSlot() throws Exception {
        String json = """
                {
                  "status": "WATER_NOT_METER",
                  "errorMessage": ""
                }
                """;

        MeterPairValidationResponse res = service.parseMeterPairResponse(json);

        assertFalse(Boolean.TRUE.equals(res.getValid()));
        assertEquals("WATER_NOT_METER", res.getStatus());
        assertEquals("WATER", res.getSlot());
        assertEquals("Ảnh Công Tơ Nước Không Đúng", res.getTitle());
        assertFalse(res.getMessage().isBlank());
    }

    @Test
    void parseMeterPairResponse_returnsDuplicateAndQualityErrors() throws Exception {
        MeterPairValidationResponse dupElec = service.parseMeterPairResponse("{\"status\":\"DUPLICATE_ELEC\"}");
        MeterPairValidationResponse glare = service.parseMeterPairResponse("{\"status\":\"GLARE\",\"slot\":\"WATER\"}");

        assertFalse(Boolean.TRUE.equals(dupElec.getValid()));
        assertEquals("DUPLICATE_ELEC", dupElec.getStatus());
        assertEquals("Tải Trùng Công Tơ Điện", dupElec.getTitle());

        assertFalse(Boolean.TRUE.equals(glare.getValid()));
        assertEquals("GLARE", glare.getStatus());
        assertEquals("WATER", glare.getSlot());
        assertEquals("Ảnh Bị Loá Sáng", glare.getTitle());
    }
}
