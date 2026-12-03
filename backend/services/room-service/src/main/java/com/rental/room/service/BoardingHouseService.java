package com.rental.room.service;

import com.rental.room.dto.BoardingHouseResponse;
import com.rental.room.dto.CreateBoardingHouseRequest;
import com.rental.room.dto.DistrictSummaryResponse;

import java.util.List;

public interface BoardingHouseService {
    BoardingHouseResponse createBoardingHouse(CreateBoardingHouseRequest request);
    List<BoardingHouseResponse> getAllBoardingHouses();
    List<BoardingHouseResponse> getAllBoardingHouses(String district, String status);
    List<DistrictSummaryResponse> getDistrictSummaries();
    BoardingHouseResponse updateBoardingHouse(Long id, CreateBoardingHouseRequest request);
    BoardingHouseResponse approveBoardingHouse(Long id);
    void deleteBoardingHouse(Long id);
}
