import { getHouseFullAddress } from '../../properties/property.presentation.js';
import { buildTenantPropertyCatalog, roomBelongsToProperty } from '../../properties/property.catalog.js';
import { mapProperty } from '../../properties/property.mapper.js';
import { getRoomImage } from '../room.presentation.js';
import { useState, useMemo, useRef, useEffect } from 'react';
import api from '../../../shared/api/client';
import { data as extractApiData, camel } from '../../../shared/utils/data.js';

import {
  MapPin,
  Building2,
  ChevronRight,
  Search,
  FileText,
  X
} from 'lucide-react';
import { useData } from '../../../shared/data/RentalDataContext';
import Modal from '../../../components/shared/Modal';
import HoldDepositDetails from '../../../components/rooms/HoldDepositDetails.jsx';
import { tenantRoomRequests, isRentalRequest, roomStatusLabel, requestStatusLabel } from '../room.rules.js';
import { useTenantResidency } from '../../tenants/useTenantResidency';
import TenantBuildingRooms from '../../../components/rooms/TenantBuildingRooms';
import { useReservationRefresh } from '../useReservationRefresh.js';

export default function TenantRoomsPage() {
  const residency = useTenantResidency();
  return residency.hasActiveRental
    ? <TenantBuildingRooms residency={residency} />
    : <TenantRoomMarketplace key={residency.currentTenant?.id || 'visitor'} currentTenant={residency.currentTenant} />;
}

function TenantRoomMarketplace({ currentTenant }) {
  const { boardingHouses: apiBoardingHouses = [] } = useData() || {};


  const {
    rooms = [],
    roomRequests = [],
    submitRoomRequest,
    refreshData
  } = useData();

  const [selectedHouse, setSelectedHouse] = useState('ALL');
  const [selectedDistrict, setSelectedDistrict] = useState(null);
  const [districts, setDistricts] = useState([]);
  const [loadingDistricts, setLoadingDistricts] = useState(true);
  const [districtsError, setDistrictsError] = useState('');
  const [districtHouses, setDistrictHouses] = useState([]);
  const [loadingDistrictHouses, setLoadingDistrictHouses] = useState(false);
  const [districtHousesError, setDistrictHousesError] = useState('');
  const [tenantViewAllFlat, setTenantViewAllFlat] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [priceRange, setPriceRange] = useState('ALL');

  const [selectedRoomDetails, setSelectedRoomDetails] = useState(null);
  const [selectedHold, setSelectedHold] = useState(null);
  const [reservingRoomId, setReservingRoomId] = useState(null);
  const [reservationError, setReservationError] = useState('');
  const reservationInFlight = useRef(false);
  const newlyHeldRooms = useRef(new Map());
  const ownRequests = tenantRoomRequests(roomRequests, currentTenant?.id);
  const activeHolds = ownRequests.filter(req => isRentalRequest(req) && req.status === 'HOLDING');
  useReservationRefresh(activeHolds.length > 0 || rooms.some(room => room.status === 'HOLDING'));
  const [showRequestsHistory, setShowRequestsHistory] = useState(false);
  const [actionToast, setActionToast] = useState(null);


  const { visibleHouses: visibleHousesForUser, visibleRooms } = useMemo(
    () => buildTenantPropertyCatalog(apiBoardingHouses, rooms),
    [apiBoardingHouses, rooms],
  );

  useEffect(() => {
    let cancelled = false;
    setLoadingDistricts(true);
    setDistrictsError('');
    api.get('/properties/districts')
      .then((res) => {
        if (cancelled) return;
        const list = extractApiData(res);
        setDistricts(Array.isArray(list) ? list.map(camel) : []);
      })
      .catch((err) => {
        if (cancelled) return;
        setDistrictsError(err.message || 'Không thể tải danh sách quận / huyện.');
      })
      .finally(() => {
        if (!cancelled) setLoadingDistricts(false);
      });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!selectedDistrict) {
      setDistrictHouses([]);
      setDistrictHousesError('');
      setLoadingDistrictHouses(false);
      return;
    }
    let cancelled = false;
    setLoadingDistrictHouses(true);
    setDistrictHousesError('');
    api.get('/properties', { params: { district: selectedDistrict, status: 'ACTIVE' } })
      .then((res) => {
        if (cancelled) return;
        const list = extractApiData(res);
        const mapped = Array.isArray(list) ? list.map((item) => mapProperty(camel(item))) : [];
        setDistrictHouses(mapped);
      })
      .catch((err) => {
        if (cancelled) return;
        setDistrictHousesError(err.message || `Không thể tải danh sách cơ sở tại ${selectedDistrict}.`);
        setDistrictHouses([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingDistrictHouses(false);
      });
    return () => { cancelled = true; };
  }, [selectedDistrict]);

  const selectedHouseObj = useMemo(() => {
    if (selectedHouse === 'ALL') return null;
    return districtHouses.find((h) => h.code === selectedHouse)
      || visibleHousesForUser.find((h) => h.code === selectedHouse)
      || null;
  }, [selectedHouse, districtHouses, visibleHousesForUser]);

  // Lọc phòng hiển thị
  const filteredRooms = useMemo(() => {
    return visibleRooms.filter((room) => {
      if (selectedHouse !== 'ALL') {
        if (selectedHouseObj ? !roomBelongsToProperty(room, selectedHouseObj) : room.houseCode !== selectedHouse) {
          return false;
        }
      }
      if (selectedDistrict && !tenantViewAllFlat && selectedHouse === 'ALL') {
        if (!districtHouses.some((house) => roomBelongsToProperty(room, house))) return false;
      }
      if (filterStatus === 'AVAILABLE' && room.status !== 'AVAILABLE') return false;
      if (filterStatus === 'HOLDING' && room.status !== 'HOLDING') return false;
      if (filterStatus !== 'ALL' && room.status !== filterStatus) return false;

      if (priceRange === 'UNDER_3M' && room.price >= 3000000) return false;
      if (priceRange === '3M_5M' && (room.price < 3000000 || room.price > 5000000)) return false;
      if (priceRange === 'OVER_5M' && room.price <= 5000000) return false;

      if (searchTerm) {
        const q = searchTerm.toLowerCase();
        const matchNum = room.number && room.number.toLowerCase().includes(q);
        const matchHouse = room.house && room.house.toLowerCase().includes(q);
        const matchAmenities = Array.isArray(room.amenities) && room.amenities.some((a) => a.toLowerCase().includes(q));
        if (!matchNum && !matchHouse && !matchAmenities) return false;
      }

      return true;
    });
  }, [visibleRooms, selectedHouse, selectedHouseObj, selectedDistrict, districtHouses, tenantViewAllFlat, filterStatus, priceRange, searchTerm]);

  const handleDepositClick = async (room) => {
    if (reservationInFlight.current) return;
    const cached = newlyHeldRooms.current.get(room.id);
    const existing = ownRequests.find(req => isRentalRequest(req) && String(req.targetRoomId) === String(room.id) && ['HOLDING', 'PENDING'].includes(req.status))
      || (cached && !ownRequests.some(req => req.id === cached.id) ? cached : null);
    if (existing) { setSelectedHold(existing); return; }
    if (!currentTenant?.id) { setReservationError('Không tìm thấy hồ sơ khách thuê của bạn. Vui lòng liên hệ quản lý.'); return; }
    if (room.status !== 'AVAILABLE') return;
    reservationInFlight.current = true;
    setReservingRoomId(room.id);
    setReservationError('');
    try {
      const result = await submitRoomRequest({
        type: 'RENT', tenantId: currentTenant.id, targetRoomId: room.id, durationMonths: 12,
        note: 'Đặt cọc giữ phòng. Khoản nộp trước 1.000.000 đ tính vào tổng cọc một tháng tiền thuê; chờ quản lý xác nhận tiền thực nhận.'
      });
      const hold = result.data || result;
      newlyHeldRooms.current.set(room.id, { ...hold, roomNumber: room.number });
      setSelectedHold({ ...hold, roomNumber: room.number });
      setActionToast('Đã giữ phòng. Vui lòng liên hệ quản lý cơ sở để nộp cọc và xác nhận tiền thực nhận.');
    } catch (error) {
      setSelectedHold(null);
      setActionToast(null);
      try { await refreshData(); } catch { /* Keep the original reservation error visible. */ }
      setReservationError(error.message || 'Không thể giữ phòng. Vui lòng thử lại.');
    }
    finally { reservationInFlight.current = false; setReservingRoomId(null); }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-purple-600 mb-1">
            <MapPin className="w-3.5 h-3.5" />
            <span>
              {selectedHouse !== 'ALL'
                ? `Cơ sở: ${selectedHouseObj?.name || selectedHouse}`
                : selectedDistrict && !tenantViewAllFlat
                  ? `Quận / Huyện: ${selectedDistrict}`
                  : 'Tra Cứu Phòng Trọ Theo Quận / Huyện & Cơ Sở'}
            </span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Khám Phá Phòng Trọ & Đặt Cọc Giữ Chỗ
          </h1>
          <p className="text-slate-500 text-sm mt-0.5 font-medium">
            Tìm phòng tại các cơ sở của nhiều chủ trọ, xem tiện ích và gửi yêu cầu đặt cọc giữ chỗ.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowRequestsHistory(true)}
            className="px-3.5 py-2 bg-white border border-slate-200 hover:border-purple-300 text-slate-700 font-bold text-xs rounded-xl shadow-xs transition-all cursor-pointer flex items-center gap-1.5"
          >
            <FileText className="w-3.5 h-3.5 text-purple-600" />
            <span>Đơn Của Tôi</span>
          </button>
        </div>
      </div>

      {actionToast && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold rounded-xl flex items-center justify-between">
          <span>{actionToast}</span>
          <button onClick={() => setActionToast(null)}>✕</button>
        </div>
      )}

      {reservationError && <p role="alert" className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs">{reservationError}</p>}
      {activeHolds.map(hold => <div key={hold.id} className="bento-card p-4 border border-amber-200 bg-white"><HoldDepositDetails request={hold} /></div>)}

      {/* Breadcrumb Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div className="flex items-center gap-1.5 text-xs font-semibold flex-wrap">
          <button
            type="button"
            onClick={() => {
              setSelectedDistrict(null);
              setTenantViewAllFlat(false);
              setSelectedHouse('ALL');
            }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl transition-all cursor-pointer ${!selectedDistrict && selectedHouse === 'ALL' && !tenantViewAllFlat
                ? 'bg-purple-600 text-white font-extrabold shadow-sm'
                : 'text-slate-600 hover:text-purple-700 hover:bg-purple-50'
              }`}
          >
            <span>🏠 Tất Cả Quận / Huyện</span>
          </button>

          {selectedDistrict && !tenantViewAllFlat && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-slate-300" />
              <button
                type="button"
                onClick={() => setSelectedHouse('ALL')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl transition-all cursor-pointer ${selectedHouse === 'ALL'
                    ? 'bg-purple-600 text-white font-extrabold shadow-sm'
                    : 'text-slate-600 hover:text-purple-700 hover:bg-purple-50'
                  }`}
              >
                <MapPin className="w-3.5 h-3.5 text-rose-500" />
                <span>{selectedDistrict}</span>
              </button>
            </>
          )}

          {selectedHouse !== 'ALL' && !tenantViewAllFlat && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-slate-300" />
              <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-100 text-purple-900 font-extrabold border border-purple-200">
                <Building2 className="w-3.5 h-3.5 text-purple-700" />
                <span>{selectedHouseObj?.name || selectedHouse}</span>
              </span>
            </>
          )}

          {tenantViewAllFlat && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-slate-300" />
              <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-600 text-white font-extrabold shadow-sm">
                <span>🏢 Toàn Bộ Phòng Trên Sàn</span>
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          {tenantViewAllFlat ? (
            <button
              type="button"
              onClick={() => {
                setTenantViewAllFlat(false);
                setSelectedDistrict(null);
                setSelectedHouse('ALL');
              }}
              className="flex items-center gap-1.5 text-xs font-bold text-purple-700 bg-purple-50 hover:bg-purple-100 border border-purple-200 px-3.5 py-1.5 rounded-xl transition-all cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5 text-purple-600" />
              <span>Quay lại tìm theo Quận / Huyện</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setTenantViewAllFlat(true);
                setSelectedHouse('ALL');
              }}
              className="flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-purple-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 px-3 py-1.5 rounded-xl transition-all cursor-pointer"
            >
              <span>🏢 Xem tất cả {visibleRooms.length} phòng</span>
            </button>
          )}
        </div>
      </div>

      {/* BƯỚC 1: Chọn Quận / Huyện */}
      {selectedHouse === 'ALL' && !selectedDistrict && !tenantViewAllFlat ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-700 flex items-center gap-2">
              <MapPin className="w-4 h-4 text-purple-600" />
              <span>Bước 1: Chọn Quận / Huyện Bạn Muốn Tìm Trọ</span>
            </h2>
            <span className="text-xs text-slate-500 font-medium">
              {districts.length} quận / huyện ({districts.reduce((sum, g) => sum + (Number(g.houseCount) || 0), 0)} cơ sở)
            </span>
          </div>

          {districtsError && (
            <p role="alert" className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs">
              {districtsError}
            </p>
          )}

          {loadingDistricts ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="bento-card p-5 bg-white border-slate-200/90 animate-pulse space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="w-12 h-12 rounded-2xl bg-slate-100" />
                    <div className="w-28 h-6 rounded-full bg-slate-100" />
                  </div>
                  <div className="h-5 w-40 rounded bg-slate-100" />
                  <div className="h-3 w-32 rounded bg-slate-100" />
                  <div className="h-10 w-full rounded-xl bg-slate-50" />
                </div>
              ))}
            </div>
          ) : districts.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-3xl p-10 text-center text-slate-400 text-sm">
              Hiện chưa có dữ liệu quận / huyện nào đang hoạt động.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {districts.map((group) => {
                const minPrice = Number(group.minPrice) || 0;
                const maxPrice = Number(group.maxPrice) || 0;
                return (
                  <div
                    key={group.district}
                    onClick={() => setSelectedDistrict(group.district)}
                    className="bento-card p-5 cursor-pointer hover:shadow-xl hover:border-purple-300 hover:-translate-y-0.5 transition-all duration-300 flex flex-col justify-between group border-slate-200/90 bg-white"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-purple-100 to-indigo-100 text-purple-700 flex items-center justify-center font-bold text-xl group-hover:from-purple-600 group-hover:to-indigo-600 group-hover:text-white transition-all shadow-inner">
                          <MapPin className="w-6 h-6" />
                        </div>
                        <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Còn {group.availableRoomsCount || 0} phòng trống
                        </span>
                      </div>

                      <h3 className="text-lg font-black text-slate-900 mt-4 group-hover:text-purple-700 transition-colors">
                        {group.district}
                      </h3>
                      <p className="text-xs text-slate-500 font-medium mt-1">
                        Gồm {group.houseCount || 0} cơ sở nhà trọ trực thuộc
                      </p>

                      <div className="mt-4 p-3 bg-slate-50 rounded-xl border border-slate-100 space-y-1.5 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500">Mức giá:</span>
                          <span className="font-extrabold text-purple-700">
                            {minPrice > 0 && maxPrice > 0
                              ? `${(minPrice / 1000000).toFixed(1)} Tr - ${(maxPrice / 1000000).toFixed(1)} Tr/tháng`
                              : 'Đang cập nhật'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-purple-600 group-hover:text-purple-700">
                      <span>Khám phá các cơ sở</span>
                      <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : selectedHouse === 'ALL' && selectedDistrict && !tenantViewAllFlat ? (
        /* BƯỚC 2: Chọn cơ sở tại Quận / Huyện đã chọn (GET theo quận / huyện) */
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-700 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-purple-600" />
              <span>Bước 2: Chọn Cơ Sở Nhà Trọ Tại {selectedDistrict}</span>
            </h2>
            <button
              type="button"
              onClick={() => setSelectedDistrict(null)}
              className="text-xs font-bold text-purple-600 hover:underline cursor-pointer"
            >
              ← Đổi quận / huyện khác
            </button>
          </div>

          {districtHousesError && (
            <p role="alert" className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs">
              {districtHousesError}
            </p>
          )}

          {loadingDistrictHouses ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="bento-card p-5 bg-white border-slate-200/90 animate-pulse space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-10 rounded-2xl bg-slate-100" />
                    <div className="w-24 h-6 rounded-full bg-slate-100" />
                  </div>
                  <div className="h-4 w-44 rounded bg-slate-100" />
                  <div className="h-3 w-full rounded bg-slate-100" />
                </div>
              ))}
            </div>
          ) : districtHouses.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-3xl p-10 text-center text-slate-400 text-sm">
              Không tìm thấy cơ sở nhà trọ nào đang hoạt động tại {selectedDistrict}.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {districtHouses.map((house) => {
                const houseRooms = visibleRooms.filter(room => roomBelongsToProperty(room, house));
                const vacantCount = houseRooms.filter((r) => r.status === 'AVAILABLE').length;

                return (
                  <div
                    key={house.id || house.code}
                    onClick={() => setSelectedHouse(house.code)}
                    className="bento-card p-5 cursor-pointer hover:shadow-xl hover:border-purple-300 hover:-translate-y-0.5 transition-all group bg-white border-slate-200/90"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="w-10 h-10 rounded-2xl bg-purple-50 text-purple-600 flex items-center justify-center font-bold">
                        <Building2 className="w-5 h-5" />
                      </div>
                      <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        {vacantCount} phòng trống
                      </span>
                    </div>

                    <h3 className="text-base font-bold text-slate-900 mt-3 group-hover:text-purple-700 transition-colors">
                      {house.name}
                    </h3>
                    <p className="text-xs text-slate-500 mt-1 line-clamp-2">
                      {getHouseFullAddress(house)}
                    </p>

                    <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-purple-600">
                      <span>Xem sơ đồ & bảng giá phòng</span>
                      <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* BƯỚC 3: Danh Sách Phòng Trọ */
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-slate-200/80 shadow-xs">
            <div className="flex items-center gap-2 flex-wrap">
              {['ALL', 'AVAILABLE', 'HOLDING', 'MAINTENANCE', 'LOCKED'].map((st) => (
                <button
                  key={st}
                  onClick={() => setFilterStatus(st)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${filterStatus === st
                      ? 'bg-purple-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                >
                  {st === 'ALL' ? 'Tất cả' : roomStatusLabel(st)}
                </button>
              ))}

              <select
                value={priceRange}
                onChange={(e) => setPriceRange(e.target.value)}
                className="bg-slate-100 border border-slate-200 text-slate-700 rounded-xl px-2.5 py-1.5 text-xs font-bold focus:outline-none"
              >
                <option value="ALL">Mọi mức giá</option>
                <option value="UNDER_3M">Dưới 3 triệu</option>
                <option value="3M_5M">3 - 5 triệu</option>
                <option value="OVER_5M">Trên 5 triệu</option>
              </select>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Tìm theo phòng, tiện ích..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:bg-white focus:border-purple-500 font-medium"
              />
            </div>
          </div>

          {/* Rooms Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredRooms.length === 0 ? (
              <div className="col-span-full bg-white border border-slate-200 rounded-3xl p-10 text-center text-slate-400 text-sm">
                Không tìm thấy phòng trọ nào phù hợp với bộ lọc hiện tại.
              </div>
            ) : (
              filteredRooms.map((room) => {
                return (
                  <div
                    key={room.id}
                    className="bento-card p-5 flex flex-col justify-between transition-all group bg-white border-slate-200/80"
                  >
                    <div>
                      {/* Ảnh phòng */}
                      <div className="relative h-44 -mx-5 -mt-5 mb-4 overflow-hidden rounded-t-2xl group/img bg-slate-100">
                        <img
                          src={room.image || getRoomImage(room)}
                          alt={`Ảnh phòng ${room.number}`}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 ease-out"
                          loading="lazy"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-transparent to-black/20 pointer-events-none" />

                        <div className="absolute top-2.5 right-2.5 z-10">
                          {room.status === 'AVAILABLE' ? (
                            <span className="px-2.5 py-1 text-[11px] font-bold rounded-full bg-emerald-500/90 text-white backdrop-blur-md shadow-md">
                              🟢 Còn trống
                            </span>
                          ) : room.status === 'HOLDING' ? (
                            <span className="px-2.5 py-1 text-[11px] font-bold rounded-full bg-amber-500/95 text-white backdrop-blur-md shadow-md">
                              Đặt cọc
                            </span>
                          ) : (
                            <span className="px-2.5 py-1 text-[11px] font-bold rounded-full bg-slate-900/80 text-white backdrop-blur-md shadow-md">
                              {roomStatusLabel(room.status)}
                            </span>
                          )}
                        </div>

                        <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-white text-xs pointer-events-none">
                          <span className="px-2 py-0.5 rounded-md bg-white/20 backdrop-blur-md text-[10px] font-bold">
                            {room.houseCode} • {room.floor}
                          </span>
                          <span className="font-mono font-bold bg-white/20 backdrop-blur-md px-2 py-0.5 rounded-md">
                            {room.area} m²
                          </span>
                        </div>
                      </div>

                      <div className="flex items-start justify-between">
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-xl font-black text-slate-900">{room.number}</h3>
                          </div>
                          <p className="text-xs text-slate-500 font-semibold mt-0.5">
                            {room.house || room.houseCode}
                          </p>
                        </div>

                        <div className="text-right">
                          <div className="font-black text-purple-700 text-base">
                            {(room.price || 0).toLocaleString('vi-VN')} đ
                          </div>
                          <div className="text-[10px] text-slate-400">/ tháng</div>
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {(room.amenities || []).slice(0, 4).map((a, i) => (
                          <span
                            key={i}
                            className="px-2 py-0.5 rounded-md bg-purple-50 text-[10px] font-semibold text-purple-700 border border-purple-100"
                          >
                            {a}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedRoomDetails(room)}
                        className="text-xs text-slate-700 hover:text-purple-700 font-bold px-3 py-2 bg-slate-100 hover:bg-slate-200 rounded-xl transition-all flex-1 text-center cursor-pointer"
                      >
                        Chi Tiết
                      </button>

                      {room.status === 'AVAILABLE' && (
                        <button
                          type="button"
                          disabled={reservingRoomId !== null}
                          onClick={() => handleDepositClick(room)}
                          className="text-xs text-white font-bold px-3 py-2 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 rounded-xl shadow-xs transition-all flex-1 text-center btn-press cursor-pointer"
                        >
                          {reservingRoomId === room.id ? 'Đang giữ phòng…' : 'Đặt cọc 1tr'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Room Detail Modal */}
      {selectedRoomDetails && (
        <Modal isOpen={!!selectedRoomDetails} onClose={() => setSelectedRoomDetails(null)} maxWidth="max-w-lg">
          <div className="space-y-4 text-xs">
            <div className="relative h-56 -mx-6 -mt-6 rounded-t-2xl overflow-hidden bg-slate-900">
              <img
                src={selectedRoomDetails.image || getRoomImage(selectedRoomDetails)}
                alt="Room"
                className="w-full h-full object-cover"
              />
              <button
                onClick={() => setSelectedRoomDetails(null)}
                className="absolute top-3 right-3 p-1.5 bg-black/60 text-white rounded-full hover:bg-black cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
              <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between text-white">
                <div>
                  <h3 className="text-xl font-black">{selectedRoomDetails.number}</h3>
                  <p className="text-xs opacity-90">{selectedRoomDetails.house || selectedRoomDetails.houseCode}</p>
                </div>
                <div className="text-right">
                  <span className="text-lg font-black text-amber-300">
                    {(selectedRoomDetails.price || 0).toLocaleString('vi-VN')} đ
                  </span>
                  <span className="text-[11px] block">/ tháng</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 p-3 bg-slate-50 rounded-xl">
              <div>
                <span className="text-slate-500">Diện tích:</span>
                <span className="font-bold ml-1">{selectedRoomDetails.area} m²</span>
              </div>
              <div>
                <span className="text-slate-500">Sức chứa:</span>
                <span className="font-bold ml-1">{selectedRoomDetails.maxOccupants || 2} người</span>
              </div>
              <div>
                <span className="text-slate-500">Vị trí:</span>
                <span className="font-bold ml-1">{selectedRoomDetails.floor}</span>
              </div>
              <div>
                <span className="text-slate-500">Trạng thái:</span>
                <span className="font-bold ml-1 text-emerald-600">
                  {roomStatusLabel(selectedRoomDetails.status)}
                </span>
              </div>
            </div>

            <div>
              <h4 className="font-bold text-slate-800 mb-2">Tiện ích trong phòng:</h4>
              <div className="flex flex-wrap gap-2">
                {(selectedRoomDetails.amenities || []).map((item, idx) => (
                  <span key={idx} className="px-2.5 py-1 rounded-lg bg-purple-50 text-purple-700 font-semibold border border-purple-200">
                    ✓ {item}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setSelectedRoomDetails(null)}
                className="px-4 py-2 font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                Đóng
              </button>
              {selectedRoomDetails.status === 'AVAILABLE' && (
                <button
                  type="button"
                  disabled={reservingRoomId !== null}
                  onClick={() => {
                    const r = selectedRoomDetails;
                    setSelectedRoomDetails(null);
                    handleDepositClick(r);
                  }}
                  className="px-5 py-2 font-bold bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white rounded-xl shadow-md cursor-pointer"
                >
                  Đặt Cọc Giữ Chỗ (1 Triệu)
                </button>
              )}
            </div>
          </div>
        </Modal>
      )}

      {selectedHold && <Modal isOpen={!!selectedHold} onClose={() => setSelectedHold(null)} maxWidth="max-w-lg">
        <div className="space-y-4">
          <div className="flex justify-between items-center"><h3 className="font-bold text-slate-900">Thông tin đặt cọc</h3><button aria-label="Đóng" onClick={() => setSelectedHold(null)}><X className="w-4 h-4" /></button></div>
          <HoldDepositDetails request={ownRequests.find(req => req.id === selectedHold.id) || selectedHold} />
        </div>
      </Modal>}

      {/* Requests History Modal */}
      {showRequestsHistory && (
        <Modal isOpen={showRequestsHistory} onClose={() => setShowRequestsHistory(false)} maxWidth="max-w-md">
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-sm">Lịch Sử Đơn Của Bạn</h3>
              <button onClick={() => setShowRequestsHistory(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              {ownRequests.length === 0 ? (
                <p className="text-center py-6 text-slate-400">Bạn chưa gửi đơn nào</p>
              ) : (
                ownRequests.map((req) => (
                  <div key={req.id} className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1">
                    <div className="flex justify-between font-bold">
                      <span>{['RENT', 'RENTAL', 'NEW_RENT'].includes(req.type) ? 'Đơn Thuê Phòng / Đặt Cọc' : req.type === 'TRANSFER' ? 'Đổi Phòng' : 'Ở Ghép'}</span>
                      <span className={`px-2 py-0.5 rounded text-[10px] ${req.status === 'APPROVED' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                        }`}>
                        {requestStatusLabel(req.status)}
                      </span>
                    </div>
                    {isRentalRequest(req) ? <HoldDepositDetails request={req} /> : <div className="text-slate-500">Phòng: {req.roomNumber || req.targetRoom}</div>}
                  </div>
                ))
              )}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
