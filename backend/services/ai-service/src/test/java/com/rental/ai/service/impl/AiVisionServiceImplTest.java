package com.rental.ai.service.impl;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.rental.ai.dto.IdCardOcrResponse;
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
}
