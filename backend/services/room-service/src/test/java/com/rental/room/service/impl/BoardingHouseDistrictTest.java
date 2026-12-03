package com.rental.room.service.impl;

import com.rental.room.dto.BoardingHouseResponse;
import com.rental.room.dto.DistrictSummaryResponse;
import com.rental.room.entity.*;
import com.rental.room.repository.BoardingHouseRepository;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class BoardingHouseDistrictTest {
    private final BoardingHouseRepository houses = mock(BoardingHouseRepository.class);
    private final BoardingHouseServiceImpl service = new BoardingHouseServiceImpl(houses);

    private BoardingHouse buildHouse(Long id, String name, String district, String status, Room... rooms) {
        Floor floor = Floor.builder().rooms(List.of(rooms)).build();
        Building building = Building.builder().floors(List.of(floor)).build();
        return BoardingHouse.builder()
                .id(id)
                .name(name)
                .address("Địa chỉ " + name)
                .district(district)
                .status(status)
                .buildings(List.of(building))
                .build();
    }

    @Test
    void getDistrictSummariesGroupsActiveHousesAndComputesStats() {
        BoardingHouse h1 = buildHouse(1L, "Cơ Sở 1", "Cầu Giấy", "ACTIVE",
                Room.builder().status(RoomStatus.AVAILABLE).basePrice(new BigDecimal("3500000")).build(),
                Room.builder().status(RoomStatus.OCCUPIED).basePrice(new BigDecimal("4500000")).build());
        BoardingHouse h2 = buildHouse(2L, "Cơ Sở 2", "Hai Bà Trưng", "ACTIVE",
                Room.builder().status(RoomStatus.AVAILABLE).basePrice(new BigDecimal("3000000")).build());
        BoardingHouse h3 = buildHouse(3L, "Cơ Sở 3", null, "ACTIVE",
                Room.builder().status(RoomStatus.AVAILABLE).basePrice(new BigDecimal("2500000")).build());
        BoardingHouse h4 = buildHouse(4L, "Cơ Sở Chờ Duyệt", "Tây Hồ", "PENDING_APPROVAL",
                Room.builder().status(RoomStatus.AVAILABLE).basePrice(new BigDecimal("5000000")).build());

        when(houses.findAll()).thenReturn(List.of(h1, h2, h3, h4));

        List<DistrictSummaryResponse> summaries = service.getDistrictSummaries();
        assertEquals(3, summaries.size());
        assertEquals("Cầu Giấy", summaries.get(0).getDistrict());
        assertEquals(1, summaries.get(0).getHouseCount());
        assertEquals(2, summaries.get(0).getTotalRoomsCount());
        assertEquals(1, summaries.get(0).getAvailableRoomsCount());
        assertEquals(new BigDecimal("3500000"), summaries.get(0).getMinPrice());
        assertEquals(new BigDecimal("4500000"), summaries.get(0).getMaxPrice());

        assertEquals("Hai Bà Trưng", summaries.get(1).getDistrict());
        assertEquals(BoardingHouseServiceImpl.UNASSIGNED_DISTRICT, summaries.get(2).getDistrict());
    }

    @Test
    void getAllBoardingHousesFiltersByDistrictAndStatus() {
        BoardingHouse h1 = buildHouse(1L, "Cơ Sở 1", "Cầu Giấy", "ACTIVE");
        BoardingHouse h2 = buildHouse(2L, "Cơ Sở 2", "Cầu Giấy", "PENDING_APPROVAL");
        BoardingHouse h3 = buildHouse(3L, "Cơ Sở 3", "Đống Đa", "ACTIVE");
        BoardingHouse h4 = buildHouse(4L, "Cơ Sở 4", null, "ACTIVE");

        when(houses.findAll()).thenReturn(List.of(h1, h2, h3, h4));

        List<BoardingHouseResponse> cauGiayActive = service.getAllBoardingHouses("Cầu Giấy", "ACTIVE");
        assertEquals(1, cauGiayActive.size());
        assertEquals(1L, cauGiayActive.get(0).getId());
        assertEquals("Cầu Giấy", cauGiayActive.get(0).getDistrict());

        List<BoardingHouseResponse> otherDistrict = service.getAllBoardingHouses(BoardingHouseServiceImpl.UNASSIGNED_DISTRICT, "ACTIVE");
        assertEquals(1, otherDistrict.size());
        assertEquals(4L, otherDistrict.get(0).getId());
    }
}
