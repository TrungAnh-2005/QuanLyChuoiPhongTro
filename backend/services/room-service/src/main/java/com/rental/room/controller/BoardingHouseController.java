package com.rental.room.controller;

import com.rental.room.dto.ApiResponse;
import com.rental.room.dto.BoardingHouseResponse;
import com.rental.room.dto.CreateBoardingHouseRequest;
import com.rental.room.dto.DistrictSummaryResponse;
import com.rental.room.service.BoardingHouseService;
import com.rental.room.exception.AppException;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Arrays;

@RestController
@RequestMapping("/api/properties")
@RequiredArgsConstructor
public class BoardingHouseController {

    private final BoardingHouseService boardingHouseService;

    @PostMapping
    public ResponseEntity<ApiResponse<BoardingHouseResponse>> createBoardingHouse(
            @Valid @RequestBody CreateBoardingHouseRequest request, @RequestHeader("X-User-Id") Long userId
    ) {
        request.setOwnerId(userId);
        BoardingHouseResponse response = boardingHouseService.createBoardingHouse(request);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.success(response, "Boarding house created successfully"));
    }

    @GetMapping
    public ResponseEntity<ApiResponse<List<BoardingHouseResponse>>> getAllBoardingHouses(
            @RequestParam(required = false) String district,
            @RequestParam(required = false) String status
    ) {
        List<BoardingHouseResponse> response = (district == null && status == null)
                ? boardingHouseService.getAllBoardingHouses()
                : boardingHouseService.getAllBoardingHouses(district, status);
        return ResponseEntity.ok(ApiResponse.success(response, "Get all boarding houses successfully"));
    }

    @GetMapping("/districts")
    public ResponseEntity<ApiResponse<List<DistrictSummaryResponse>>> getDistricts() {
        List<DistrictSummaryResponse> response = boardingHouseService.getDistrictSummaries();
        return ResponseEntity.ok(ApiResponse.success(response, "Get districts successfully"));
    }

    @PutMapping("/{id}")
    public ResponseEntity<ApiResponse<BoardingHouseResponse>> updateBoardingHouse(
            @PathVariable Long id,
            @Valid @RequestBody CreateBoardingHouseRequest request, @RequestHeader("X-User-Id") Long userId
    ) {
        BoardingHouseResponse response = boardingHouseService.updateBoardingHouse(id, request);
        return ResponseEntity.ok(ApiResponse.success(response, "Boarding house updated successfully"));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<ApiResponse<Void>> deleteBoardingHouse(@PathVariable Long id) {
        boardingHouseService.deleteBoardingHouse(id);
        return ResponseEntity.ok(ApiResponse.success(null, "Boarding house deleted successfully"));
    }

    @PatchMapping("/{id}/approval")
    public ResponseEntity<ApiResponse<BoardingHouseResponse>> approveBoardingHouse(
            @PathVariable Long id, @RequestHeader(value = "X-User-Roles", defaultValue = "") String roles) {
        boolean admin = Arrays.stream(roles.split(",")).map(String::trim).anyMatch("ROLE_ADMIN"::equals);
        if (!admin) {
            throw new AppException("Chỉ Admin được phê duyệt cơ sở nhà trọ.", HttpStatus.FORBIDDEN, "ADMIN_REQUIRED");
        }
        return ResponseEntity.ok(ApiResponse.success(boardingHouseService.approveBoardingHouse(id), "Đã phê duyệt cơ sở"));
    }
}

