import { Fragment, useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Zap,
  Droplets,
  AlertTriangle,
  Receipt,
  Search,
  ChevronRight,
  ChevronDown,
  Clock,
  CheckCircle2,
  MapPin,
  FileText,
  ShieldCheck
} from 'lucide-react';
import { useData } from '../../../shared/data/RentalDataContext';
import { useTenantResidency } from '../../tenants/useTenantResidency';
import {
  filterTenantMeterHistory,
  formatDateTime,
  formatDisplayDate,
  selectTenantMeterHistory
} from '../tenant-meters.js';

const sameId = (left, right) => left != null && right != null && String(left) === String(right);

function ConfirmationBadge({ status, text }) {
  if (status === 'CONFIRMED') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
        <ShieldCheck className="w-3 h-3" />
        <span>{text}</span>
      </span>
    );
  }
  if (status === 'DISPUTING') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-orange-50 text-orange-800 border border-orange-200 whitespace-nowrap">
        <AlertTriangle className="w-3 h-3 text-orange-600" />
        <span>{text}</span>
      </span>
    );
  }
  if (status === 'AUTO_CONFIRMED') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap">
        <CheckCircle2 className="w-3 h-3 text-slate-500" />
        <span>{text}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap">
      <Clock className="w-3 h-3" />
      <span>{text}</span>
    </span>
  );
}

function MeterStatusBadge({ tone, text }) {
  if (tone === 'paid') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
        <CheckCircle2 className="w-3 h-3" />
        <span>{text}</span>
      </span>
    );
  }
  if (tone === 'overdue') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap">
        <AlertTriangle className="w-3 h-3" />
        <span>{text}</span>
      </span>
    );
  }
  if (tone === 'unpaid') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap">
        <Clock className="w-3 h-3" />
        <span>{text}</span>
      </span>
    );
  }
  if (tone === 'no_invoice') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap">
        <FileText className="w-3 h-3" />
        <span>{text}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-purple-50 text-purple-700 border border-purple-200 whitespace-nowrap">
      <Clock className="w-3 h-3" />
      <span>{text}</span>
    </span>
  );
}

export default function UserMetersPage() {
  const {
    roomMembers = [],
    invoices = [],
    allInvoices,
    readings = [],
    meterDisputes = [],
    utilityPrices = { elecPrice: 3500, waterPrice: 25000 },
    billingMonth = '',
    confirmMeterPeriod,
  } = useData();
  const { currentTenant, activeContracts, rentedRooms, hasActiveRental } = useTenantResidency();

  const [selectedRoomId, setSelectedRoomId] = useState(null);
  const [selectedPeriodId, setSelectedPeriodId] = useState(null);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmingPeriodId, setConfirmingPeriodId] = useState(null);
  const [confirmFeedback, setConfirmFeedback] = useState(null);

  const activeRoom = useMemo(() => {
    if (!rentedRooms.length) return null;
    if (selectedRoomId != null) {
      const matched = rentedRooms.find((room) => sameId(room.id, selectedRoomId));
      if (matched) return matched;
    }
    return rentedRooms[0];
  }, [rentedRooms, selectedRoomId]);

  const activeContract = useMemo(() => {
    if (!activeRoom) return null;
    return activeContracts.find((contract) => sameId(contract.roomId, activeRoom.id)) || activeContracts[0] || null;
  }, [activeContracts, activeRoom]);

  const myMemberInfo = useMemo(() => {
    if (!activeRoom || currentTenant?.id == null) return null;
    return (roomMembers || []).find(
      (member) =>
        sameId(member.roomId, activeRoom.id) &&
        sameId(member.tenantId, currentTenant.id) &&
        member.status !== 'MOVED_OUT'
    ) || null;
  }, [roomMembers, activeRoom, currentTenant]);

  const joinDateStr = useMemo(() => {
    const raw = activeContract?.startDate || myMemberInfo?.joinDate || currentTenant?.contractStart || currentTenant?.joinDate;
    return formatDisplayDate(raw);
  }, [activeContract, myMemberInfo, currentTenant]);

  const invoiceSource = allInvoices ?? invoices;

  const tenantMonthlyHistory = useMemo(
    () =>
      selectTenantMeterHistory({
        room: activeRoom,
        readings,
        invoices: invoiceSource,
        meterDisputes,
        billingMonth,
        utilityPrices,
      }),
    [activeRoom, readings, invoiceSource, meterDisputes, billingMonth, utilityPrices]
  );

  const statusCounts = useMemo(() => {
    const counts = { ALL: tenantMonthlyHistory.length, NEED_CONFIRM: 0, UNPAID: 0, PAID: 0 };
    tenantMonthlyHistory.forEach((item) => {
      if (item.needsConfirmation) counts.NEED_CONFIRM++;
      if (item.statusTone === 'paid') counts.PAID++;
      else if (item.statusTone === 'unpaid' || item.statusTone === 'overdue') counts.UNPAID++;
    });
    return counts;
  }, [tenantMonthlyHistory]);

  const filteredHistory = useMemo(
    () => filterTenantMeterHistory(tenantMonthlyHistory, statusFilter, searchQuery),
    [tenantMonthlyHistory, statusFilter, searchQuery]
  );

  const handleConfirmPeriod = async (item) => {
    if (!confirmMeterPeriod || confirmingPeriodId) return;
    setConfirmingPeriodId(item.id);
    setConfirmFeedback(null);
    try {
      await confirmMeterPeriod({
        roomId: activeRoom.id,
        period: item.monthKey,
        tenantId: currentTenant?.id,
      });
      setConfirmFeedback({
        type: 'success',
        message: `Đã xác nhận chỉ số điện nước ${item.label} cho phòng ${item.room}.`,
      });
    } catch (error) {
      setConfirmFeedback({
        type: 'error',
        message: error?.message || 'Không thể xác nhận chỉ số lúc này. Vui lòng thử lại.',
      });
    } finally {
      setConfirmingPeriodId(null);
    }
  };

  if (!hasActiveRental || !activeRoom) {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Chỉ số điện &amp; nước
          </h1>
          <p className="text-slate-500 text-sm mt-1 font-medium">
            Bạn hiện chưa có hợp đồng thuê phòng hoặc ở ghép nào được kích hoạt trong hệ thống.
          </p>
        </div>

        <div className="bg-white border border-slate-200/80 rounded-2xl p-10 text-center shadow-xs space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center border border-amber-200/60">
            <Zap className="w-7 h-7" />
          </div>
          <div className="space-y-1">
            <h3 className="font-bold text-slate-800 text-base">Chưa có dữ liệu công tơ điện nước</h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
              Sau khi bạn được Chủ trọ phê duyệt đăng ký thuê phòng hoặc vào ở ghép, danh sách kỳ chốt điện nước và tính năng xác nhận/khiếu nại sẽ tự động mở tại đây.
            </p>
          </div>
          <Link
            to="/rooms"
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white rounded-xl text-xs font-bold shadow-md shadow-purple-600/20 transition-all cursor-pointer"
          >
            <span>Xem danh sách phòng &amp; đăng ký thuê</span>
          </Link>
        </div>
      </div>
    );
  }

  const latestRecord = tenantMonthlyHistory[0] || null;
  const roomNumber = activeRoom.number || activeRoom.roomNumber || `P.${activeRoom.id}`;
  const houseName = activeRoom.house || activeRoom.houseName || activeRoom.houseCode || 'Cơ sở đang thuê';
  const displayElecPrice = latestRecord?.elecUnitPrice ?? utilityPrices.elecPrice ?? 3500;
  const displayWaterPrice = latestRecord?.waterUnitPrice ?? utilityPrices.waterPrice ?? 25000;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Chỉ số điện &amp; nước • Phòng {roomNumber}
          </h1>
          <p className="text-slate-500 text-sm mt-1 font-medium">
            Nhấp vào từng kỳ để kiểm tra chi tiết, xác nhận chỉ số (tự động xác nhận sau 24 giờ nếu không có phản hồi) hoặc gửi khiếu nại.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold">
            <Zap className="w-3.5 h-3.5 text-amber-600" />
            <span className="font-mono">{Number(displayElecPrice).toLocaleString('vi-VN')} đ/kWh</span>
          </div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-xs font-bold">
            <Droplets className="w-3.5 h-3.5 text-blue-600" />
            <span className="font-mono">{Number(displayWaterPrice).toLocaleString('vi-VN')} đ/m³</span>
          </div>
        </div>
      </div>

      {confirmFeedback && (
        <div
          role="status"
          className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center gap-2 ${
            confirmFeedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-700'
          }`}
        >
          {confirmFeedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{confirmFeedback.message}</span>
        </div>
      )}

      {/* Bộ chuyển phòng nếu người thuê có nhiều hợp đồng đang hoạt động */}
      {rentedRooms.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-bold text-slate-500">Chọn phòng:</span>
          {rentedRooms.map((room) => {
            const isSelected = sameId(room.id, activeRoom.id);
            return (
              <button
                key={room.id}
                type="button"
                onClick={() => {
                  setSelectedRoomId(room.id);
                  setSelectedPeriodId(null);
                  setStatusFilter('ALL');
                }}
                className={`px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-purple-600 text-white shadow-xs'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                Phòng {room.number || room.roomNumber || room.id}
              </button>
            );
          })}
        </div>
      )}

      {/* Thống kê nhanh */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bento-card p-4 space-y-1">
          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Phòng đang ở</div>
          <div className="text-xl font-black text-purple-700">{roomNumber}</div>
          <div className="text-xs text-slate-500 font-medium truncate">{houseName}</div>
        </div>

        <div className="bento-card p-4 space-y-1">
          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Ngày vào ở</div>
          <div className="text-xl font-black text-slate-900">{joinDateStr}</div>
          <div className="text-xs text-slate-500 font-medium">
            {tenantMonthlyHistory.length} kỳ đã ghi nhận • {statusCounts.NEED_CONFIRM} kỳ chờ xác nhận
          </div>
        </div>

        <div className="bento-card p-4 space-y-1">
          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Điện kỳ gần nhất {latestRecord ? `(${latestRecord.monthKey})` : ''}
          </div>
          <div className="text-xl font-black text-amber-600 font-mono">
            {latestRecord?.hasElectricity ? (
              <>
                {latestRecord.elecUsed} <span className="text-xs font-bold text-slate-500">kWh</span>
              </>
            ) : (
              <span className="text-slate-400">—</span>
            )}
          </div>
          <div className="text-xs text-slate-500 font-medium">
            {latestRecord?.hasElectricity
              ? `${latestRecord.elecCost.toLocaleString('vi-VN')} đ • Số mới: ${latestRecord.newElec}`
              : 'Chưa có kỳ chốt điện'}
          </div>
        </div>

        <div className="bento-card p-4 space-y-1">
          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Nước kỳ gần nhất {latestRecord ? `(${latestRecord.monthKey})` : ''}
          </div>
          <div className="text-xl font-black text-blue-600 font-mono">
            {latestRecord?.hasWater ? (
              <>
                {latestRecord.waterUsed} <span className="text-xs font-bold text-slate-500">m³</span>
              </>
            ) : (
              <span className="text-slate-400">—</span>
            )}
          </div>
          <div className="text-xs text-slate-500 font-medium">
            {latestRecord?.hasWater
              ? `${latestRecord.waterCost.toLocaleString('vi-VN')} đ • Số mới: ${latestRecord.newWater}`
              : 'Chưa có kỳ chốt nước'}
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-1.5 flex-wrap text-xs">
          {[
            { id: 'ALL', label: `Tất cả (${statusCounts.ALL})` },
            { id: 'NEED_CONFIRM', label: `Chờ xác nhận (${statusCounts.NEED_CONFIRM})` },
            { id: 'UNPAID', label: `Chờ thanh toán (${statusCounts.UNPAID})` },
            { id: 'PAID', label: `Đã thanh toán (${statusCounts.PAID})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-purple-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm kỳ (09/2026), mã hóa đơn..."
            className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:bg-white focus:border-purple-500 font-medium"
          />
        </div>
      </div>

      {/* Master List Table + Expandable Dropdown Row */}
      <div className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden shadow-xs">
        {filteredHistory.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-purple-50 text-purple-600 flex items-center justify-center border border-purple-200/60">
              <Zap className="w-7 h-7" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-bold text-slate-800">
                {tenantMonthlyHistory.length === 0
                  ? `Chưa có kỳ chốt chỉ số điện nước nào cho phòng ${roomNumber}`
                  : 'Không tìm thấy kỳ đối soát phù hợp'}
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                {tenantMonthlyHistory.length === 0
                  ? 'Khi Ban Quản Lý ghi nhận chỉ số công tơ điện nước hàng tháng, từng kỳ đối soát và hóa đơn liên kết sẽ hiển thị tại đây.'
                  : 'Hãy thử đổi bộ lọc trạng thái hoặc từ khóa tìm kiếm để xem các kỳ chốt số khác.'}
              </p>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 text-[11px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3.5">Kỳ đối soát</th>
                  <th className="px-4 py-3.5">Điện tiêu thụ</th>
                  <th className="px-4 py-3.5">Nước tiêu thụ</th>
                  <th className="px-4 py-3.5">Tổng tiền điện nước</th>
                  <th className="px-4 py-3.5">Xác nhận số</th>
                  <th className="px-4 py-3.5">Trạng thái hóa đơn</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredHistory.map((item) => {
                  const isSelected = String(item.id) === String(selectedPeriodId);
                  const isBusy = confirmingPeriodId === item.id;

                  return (
                    <Fragment key={item.id}>
                      <tr
                        onClick={() => setSelectedPeriodId(isSelected ? null : item.id)}
                        aria-expanded={isSelected}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-purple-50/70' : 'hover:bg-slate-50/90'
                        }`}
                      >
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            {isSelected ? (
                              <ChevronDown className="w-4 h-4 text-purple-600 shrink-0" />
                            ) : (
                              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                            )}
                            <span className="font-extrabold text-slate-900">{item.label}</span>
                            {item.isCurrent && (
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-purple-100 text-purple-700 border border-purple-200">
                                Kỳ hiện tại
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          {item.hasElectricity ? (
                            <div>
                              <div className="font-bold font-mono text-amber-700">
                                +{item.elecUsed} kWh
                              </div>
                              <div className="text-[11px] text-slate-500 font-mono">
                                {item.oldElec} → {item.newElec}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400 italic">Chưa chốt</span>
                          )}
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          {item.hasWater ? (
                            <div>
                              <div className="font-bold font-mono text-blue-700">
                                +{item.waterUsed} m³
                              </div>
                              <div className="text-[11px] text-slate-500 font-mono">
                                {item.oldWater} → {item.newWater}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400 italic">Chưa chốt</span>
                          )}
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          {item.recorded ? (
                            <div>
                              <div className="font-extrabold font-mono text-slate-900">
                                {item.totalUtilityCost.toLocaleString('vi-VN')} đ
                              </div>
                              {item.invoiceCode && (
                                <div className="text-[11px] text-indigo-600 font-mono font-semibold">
                                  {item.invoiceCode}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400 font-medium">Chờ chốt đủ số</span>
                          )}
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <ConfirmationBadge status={item.confirmationStatus} text={item.confirmationText} />
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <MeterStatusBadge tone={item.statusTone} text={item.statusText} />
                        </td>
                      </tr>

                      {isSelected && (
                        <tr className="bg-slate-50/80">
                          <td colSpan={6} className="p-0 border-t border-purple-200/70">
                            <div className="p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs animate-in fade-in">
                              {/* Left: Chi tiết 2 công tơ Điện & Nước */}
                              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
                                {/* Điện */}
                                <div className="bg-white border border-amber-200/80 rounded-2xl p-4 space-y-3 shadow-2xs">
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                      <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center shrink-0">
                                        <Zap className="w-4 h-4" />
                                      </div>
                                      <div>
                                        <div className="font-bold text-slate-900">Công tơ Điện</div>
                                        <div className="text-[11px] text-slate-500 font-mono">
                                          {item.elecUnitPrice.toLocaleString('vi-VN')} đ/kWh
                                        </div>
                                      </div>
                                    </div>
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                        item.hasElectricity
                                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                                          : 'bg-slate-100 text-slate-500 border-slate-200'
                                      }`}
                                    >
                                      {item.hasElectricity ? 'Đã chốt' : 'Chưa chốt'}
                                    </span>
                                  </div>

                                  <div className="grid grid-cols-3 gap-2 bg-slate-50 rounded-xl p-2.5 border border-slate-200/70 text-center">
                                    <div>
                                      <span className="text-[10px] text-slate-500 block font-semibold">Số cũ</span>
                                      <span className="text-sm font-black font-mono text-slate-700">
                                        {item.hasElectricity ? item.oldElec : '—'}
                                      </span>
                                    </div>
                                    <div>
                                      <span className="text-[10px] text-slate-500 block font-semibold">Số mới</span>
                                      <span className="text-sm font-black font-mono text-amber-700">
                                        {item.hasElectricity ? item.newElec : '—'}
                                      </span>
                                    </div>
                                    <div>
                                      <span className="text-[10px] text-slate-500 block font-semibold">Tiêu thụ</span>
                                      <span className="text-sm font-black font-mono text-emerald-600">
                                        {item.hasElectricity ? `+${item.elecUsed}` : '—'}
                                      </span>
                                    </div>
                                  </div>

                                  <div className="space-y-1 pt-1 border-t border-slate-100 text-[11px]">
                                    <div className="flex items-center justify-between">
                                      <span className="text-slate-500">Ngày ghi số:</span>
                                      <span className="font-mono font-semibold text-slate-700">
                                        {formatDisplayDate(item.elecReadingDate)}
                                      </span>
                                    </div>
                                    <div className="flex items-center justify-between text-xs pt-1">
                                      <span className="text-slate-600 font-semibold">Thành tiền điện:</span>
                                      <strong className="font-mono text-amber-800">
                                        {item.hasElectricity ? `${item.elecCost.toLocaleString('vi-VN')} đ` : 'Chưa chốt'}
                                      </strong>
                                    </div>
                                  </div>
                                </div>

                                {/* Nước */}
                                <div className="bg-white border border-blue-200/80 rounded-2xl p-4 space-y-3 shadow-2xs">
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                      <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 border border-blue-200 flex items-center justify-center shrink-0">
                                        <Droplets className="w-4 h-4" />
                                      </div>
                                      <div>
                                        <div className="font-bold text-slate-900">Đồng hồ Nước</div>
                                        <div className="text-[11px] text-slate-500 font-mono">
                                          {item.waterUnitPrice.toLocaleString('vi-VN')} đ/m³
                                        </div>
                                      </div>
                                    </div>
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                        item.hasWater
                                          ? 'bg-blue-50 text-blue-800 border-blue-200'
                                          : 'bg-slate-100 text-slate-500 border-slate-200'
                                      }`}
                                    >
                                      {item.hasWater ? 'Đã chốt' : 'Chưa chốt'}
                                    </span>
                                  </div>

                                  <div className="grid grid-cols-3 gap-2 bg-slate-50 rounded-xl p-2.5 border border-slate-200/70 text-center">
                                    <div>
                                      <span className="text-[10px] text-slate-500 block font-semibold">Số cũ</span>
                                      <span className="text-sm font-black font-mono text-slate-700">
                                        {item.hasWater ? item.oldWater : '—'}
                                      </span>
                                    </div>
                                    <div>
                                      <span className="text-[10px] text-slate-500 block font-semibold">Số mới</span>
                                      <span className="text-sm font-black font-mono text-blue-700">
                                        {item.hasWater ? item.newWater : '—'}
                                      </span>
                                    </div>
                                    <div>
                                      <span className="text-[10px] text-slate-500 block font-semibold">Tiêu thụ</span>
                                      <span className="text-sm font-black font-mono text-emerald-600">
                                        {item.hasWater ? `+${item.waterUsed}` : '—'}
                                      </span>
                                    </div>
                                  </div>

                                  <div className="space-y-1 pt-1 border-t border-slate-100 text-[11px]">
                                    <div className="flex items-center justify-between">
                                      <span className="text-slate-500">Ngày ghi số:</span>
                                      <span className="font-mono font-semibold text-slate-700">
                                        {formatDisplayDate(item.waterReadingDate)}
                                      </span>
                                    </div>
                                    <div className="flex items-center justify-between text-xs pt-1">
                                      <span className="text-slate-600 font-semibold">Thành tiền nước:</span>
                                      <strong className="font-mono text-blue-800">
                                        {item.hasWater ? `${item.waterCost.toLocaleString('vi-VN')} đ` : 'Chưa chốt'}
                                      </strong>
                                    </div>
                                  </div>
                                </div>
                              </div>

                              {/* Right: Xác nhận chỉ số, Tổng hợp & Thao tác */}
                              <div className="lg:col-span-5 flex flex-col justify-between gap-3.5 bg-white border border-slate-200 rounded-2xl p-4">
                                <div className="space-y-3">
                                  <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                                    Xác nhận chỉ số &amp; đối soát hóa đơn
                                  </div>

                                  {/* Khối trạng thái xác nhận chỉ số */}
                                  {item.confirmationStatus === 'DISPUTING' ? (
                                    <div className="p-3 rounded-xl bg-orange-50 border border-orange-200 text-orange-900 space-y-1.5">
                                      <div className="font-bold flex items-center gap-1.5">
                                        <AlertTriangle className="w-3.5 h-3.5 text-orange-600 shrink-0" />
                                        <span>Đang chờ quản lý xử lý khiếu nại kỳ {item.label}</span>
                                      </div>
                                      <p className="text-[11px] leading-relaxed text-orange-800">
                                        Phòng đã gửi phiếu khiếu nại chỉ số cho kỳ này. Trạng thái xác nhận tạm dừng cho đến khi quản lý phản hồi.
                                      </p>
                                    </div>
                                  ) : item.needsConfirmation ? (
                                    <div className="space-y-2">
                                      {item.hasRejectedDispute && (
                                        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 space-y-1">
                                          <div className="text-[11px] font-bold">
                                            Khiếu nại trước đó đã bị quản lý từ chối
                                          </div>
                                          {item.latestDispute?.resolutionNotes && (
                                            <div className="text-[11px] text-rose-800">
                                              Lý do: {item.latestDispute.resolutionNotes}
                                            </div>
                                          )}
                                          <div className="text-[11px] text-rose-700">
                                            Bạn có thể xác nhận chỉ số hoặc gửi khiếu nại lại.
                                          </div>
                                        </div>
                                      )}
                                      <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 space-y-1.5">
                                        <div className="font-bold flex items-center gap-1.5">
                                          <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                          <span>Chờ bạn xác nhận chỉ số kỳ {item.label}</span>
                                        </div>
                                        <p className="text-[11px] leading-relaxed text-amber-800">
                                          Nếu không có phản hồi sau 24 giờ, hệ thống sẽ tự động xác nhận chỉ số này
                                          {item.autoConfirmAt ? ` (hạn: ${formatDateTime(item.autoConfirmAt)})` : ''}.
                                        </p>
                                      </div>
                                    </div>
                                  ) : item.confirmationStatus === 'CONFIRMED' ? (
                                    <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-start gap-2">
                                      <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                                      <div className="text-[11px] leading-relaxed">
                                        <div className="font-bold">
                                          {item.confirmedByDispute
                                            ? 'Đã xác nhận sau khi xử lý khiếu nại'
                                            : 'Người thuê đã xác nhận chỉ số'}
                                        </div>
                                        {item.confirmedAt && (
                                          <div className="text-emerald-700 font-mono">
                                            Lúc {formatDateTime(item.confirmedAt)}
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 flex items-start gap-2">
                                      <CheckCircle2 className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                                      <div className="text-[11px] leading-relaxed">
                                        <div className="font-bold">Hệ thống đã tự động xác nhận sau 24 giờ</div>
                                        {item.confirmedAt && (
                                          <div className="text-slate-500 font-mono">
                                            Lúc {formatDateTime(item.confirmedAt)}
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  )}

                                  <div className="flex items-start gap-1.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
                                    <MapPin className="w-3.5 h-3.5 text-purple-600 shrink-0 mt-0.5" />
                                    <div>
                                      <div className="font-bold text-slate-900">Phòng {item.room}</div>
                                      {item.house && (
                                        <div className="text-[11px] text-slate-500">{item.house}</div>
                                      )}
                                    </div>
                                  </div>

                                  <div className="space-y-1.5 text-xs">
                                    <div className="flex items-center justify-between">
                                      <span className="text-slate-500">Tiền điện ({item.elecUsed} kWh):</span>
                                      <span className="font-mono font-semibold text-slate-800">
                                        {item.elecCost.toLocaleString('vi-VN')} đ
                                      </span>
                                    </div>
                                    <div className="flex items-center justify-between">
                                      <span className="text-slate-500">Tiền nước ({item.waterUsed} m³):</span>
                                      <span className="font-mono font-semibold text-slate-800">
                                        {item.waterCost.toLocaleString('vi-VN')} đ
                                      </span>
                                    </div>
                                    <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                                      <span className="font-bold text-slate-700">Tổng điện &amp; nước:</span>
                                      <strong className="font-mono text-sm text-purple-700">
                                        {item.recorded
                                          ? `${item.totalUtilityCost.toLocaleString('vi-VN')} đ`
                                          : 'Chờ chốt đủ số'}
                                      </strong>
                                    </div>
                                    <div className="flex items-center justify-between pt-1">
                                      <span className="text-slate-500">Hóa đơn liên kết:</span>
                                      {item.invoiceId != null ? (
                                        <span className="font-mono font-bold text-indigo-700">
                                          {item.invoiceCode || `#${item.invoiceId}`}
                                        </span>
                                      ) : (
                                        <span className="text-slate-400 italic">Chưa phát hành</span>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-100">
                                  {item.confirmationStatus === 'DISPUTING' && (
                                    <Link
                                      to="/maintenance"
                                      onClick={(e) => e.stopPropagation()}
                                      className="px-3.5 py-2 bg-orange-50 hover:bg-orange-100 text-orange-800 border border-orange-200 font-bold text-xs rounded-xl transition-colors inline-flex items-center gap-1.5"
                                    >
                                      <AlertTriangle className="w-3.5 h-3.5 text-orange-600" />
                                      <span>Xem khiếu nại</span>
                                    </Link>
                                  )}

                                  {item.needsConfirmation && (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleConfirmPeriod(item);
                                      }}
                                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-xs transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                                    >
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      <span>{isBusy ? 'Đang xác nhận...' : 'Xác nhận chỉ số'}</span>
                                    </button>
                                  )}

                                  {item.needsConfirmation && (
                                    <Link
                                      to="/maintenance"
                                      state={{ meterDispute: { roomId: activeRoom.id, recordedPeriod: item.monthKey } }}
                                      onClick={(e) => e.stopPropagation()}
                                      className="px-3.5 py-2 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-bold text-xs rounded-xl transition-colors inline-flex items-center gap-1.5"
                                    >
                                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                                      <span>Khiếu nại chỉ số</span>
                                    </Link>
                                  )}

                                  {item.invoiceId != null && (
                                    <Link
                                      to="/invoices"
                                      onClick={(e) => e.stopPropagation()}
                                      className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl shadow-xs transition-colors inline-flex items-center gap-1.5"
                                    >
                                      <Receipt className="w-3.5 h-3.5" />
                                      <span>Xem hóa đơn</span>
                                    </Link>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
