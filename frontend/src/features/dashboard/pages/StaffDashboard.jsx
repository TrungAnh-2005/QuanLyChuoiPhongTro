import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Home,
  Users,
  DollarSign,
  AlertTriangle,
  TrendingUp,
  ArrowUpRight,
  PlusCircle,
  Receipt,
  Zap,
  Clock,
  Wrench,
  Sparkles,
  Layers,
  AlertCircle,
  LogOut,
  PieChart as PieChartIcon
} from 'lucide-react';
import {
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer
} from 'recharts';
import { useAuth } from '../../auth/AuthContext';
import { useData } from '../../../shared/data/RentalDataContext';

const CustomChartTooltip = ({ active, payload, label }) => {
  if (active && payload && payload.length) {
    const rev = payload[0]?.value || 0;
    const tgt = payload[1]?.value || 0;
    return (
      <div className="bg-slate-900/95 text-white p-3.5 rounded-2xl shadow-2xl border border-slate-700/80 backdrop-blur-xl text-xs space-y-1.5 min-w-[160px]">
        <div className="font-bold text-slate-300 pb-1 border-b border-slate-800 flex items-center justify-between">
          <span>Tháng {label}</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 font-semibold">Doanh thu</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-400">Thực thu:</span>
          <span className="font-bold text-emerald-400 font-mono">{rev.toLocaleString('vi-VN')} ₫</span>
        </div>
        {tgt > 0 && (
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-400">Chỉ tiêu:</span>
            <span className="font-bold text-slate-300 font-mono">{tgt.toLocaleString('vi-VN')} ₫</span>
          </div>
        )}
      </div>
    );
  }
  return null;
};

export default function StaffDashboard() {
  const { boardingHouses: apiBoardingHouses = [] } = useData() || {};

  const { user } = useAuth();
  const { invoices = [], allInvoices = [], billingMonth = '', tickets = [], rooms = [], tenants = [], roomRequests = [], revenueReport } = useData();

  const staffManageableHouses = useMemo(() => {
    try {
      const saved = JSON.stringify(apiBoardingHouses);
      const dynamicHouses = saved ? JSON.parse(saved) : [];
      const u = (user?.username || '').toLowerCase();
      return dynamicHouses.filter((h) => {
        if (user?.isTestMode) return true;
        if (h.ownerId != null && user?.id != null && String(h.ownerId) === String(user.id)) return true;
        const created = (h.createdBy || '').toLowerCase();
        const manager = (h.managerUsername || '').toLowerCase();
        if (created && created === u) return true;
        if (manager && manager === u) return true;
        if (user?.houseCode && h.code === user.houseCode) return true;
        return false;
      });
    } catch {
      return [];
    }
  }, [user, apiBoardingHouses]);

  const staffHouseCodes = useMemo(() => staffManageableHouses.map((h) => h.code), [staffManageableHouses]);

  const scopedRooms = useMemo(() => {
    if (staffHouseCodes.length === 0) return [];
    return rooms.filter((r) => staffHouseCodes.includes(r.houseCode));
  }, [rooms, staffHouseCodes]);

  const occupiedCount = scopedRooms.filter((r) => r.status === 'OCCUPIED').length;
  const availableCount = scopedRooms.filter((r) => r.status === 'AVAILABLE').length;
  const maintenanceCount = scopedRooms.filter((r) => r.status === 'MAINTENANCE').length;
  const isZeroSandbox = true;
  const totalRooms = scopedRooms.length;
  const occupancyRate = totalRooms > 0 ? Math.round((occupiedCount / totalRooms) * 100) : 0;

  const roomStatusData = [
    { name: 'Đang Thuê', value: occupiedCount, color: '#6366f1' },
    { name: 'Còn Trống', value: availableCount, color: '#10b981' },
    { name: 'Bảo Trì', value: maintenanceCount, color: '#f59e0b' },
  ];

  const invoiceBelongsToStaff = (inv) => {
    if (staffHouseCodes.length === 0) return false;
    if (inv.houseCode) return staffHouseCodes.includes(inv.houseCode);
    if (inv.roomId == null) return false;
    const invRoom = (rooms || []).find((r) => String(r.id) === String(inv.roomId));
    return Boolean(invRoom && staffHouseCodes.includes(invRoom.houseCode));
  };

  const pendingMeterCount = staffHouseCodes.length === 0 ? 0 : invoices.filter((i) => invoiceBelongsToStaff(i) && i.status === 'PENDING_METER').length;

  const unpaidCount = staffHouseCodes.length === 0 ? 0 : invoices.filter((i) => invoiceBelongsToStaff(i) && i.status === 'UNPAID').length;

  const staffPaidInvoices = staffHouseCodes.length === 0 ? [] : invoices.filter((i) => invoiceBelongsToStaff(i) && i.status === 'PAID');
  const monthlyPaidRevenue = staffPaidInvoices.reduce((s, i) => s + (i.total || 0), 0);

  const billingMonthLabel = useMemo(() => {
    const match = String(billingMonth || '').match(/^(\d{4})-(\d{2})$/);
    return match ? `Tháng ${Number(match[2])}/${match[1]}` : 'Kỳ Này';
  }, [billingMonth]);

  const previousMonthPaidRevenue = useMemo(() => {
    if (staffHouseCodes.length === 0) return 0;
    const match = String(billingMonth || '').match(/^(\d{4})-(\d{2})$/);
    if (!match) return 0;
    const prevDate = new Date(Number(match[1]), Number(match[2]) - 2, 1);
    const prevKey = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;
    return (allInvoices || [])
      .filter((i) => i.monthKey === prevKey && i.status === 'PAID' && invoiceBelongsToStaff(i))
      .reduce((sum, i) => sum + (i.total || 0), 0);
  }, [allInvoices, billingMonth, staffHouseCodes, rooms]);

  const revenueMoMPercent = previousMonthPaidRevenue > 0
    ? Math.round(((monthlyPaidRevenue - previousMonthPaidRevenue) / previousMonthPaidRevenue) * 1000) / 10
    : null;

  const staffActiveTenants = staffHouseCodes.length === 0 ? [] : tenants.filter((t) => {
    if (t.status !== 'ACTIVE') return false;
    const tRoom = t.room || (t.rooms && t.rooms[0]);
    if (!tRoom) return false;
    const activeCodes = Array.isArray(t.activeHouseCodes) && t.activeHouseCodes.length > 0
      ? t.activeHouseCodes
      : (t.houseCode ? [t.houseCode] : []);
    return activeCodes.some((code) => staffHouseCodes.includes(code));
  });
  const activeTenantsCount = isZeroSandbox
    ? staffActiveTenants.length
    : (staffActiveTenants.length || (scopedRooms.some((r) => r.status === 'OCCUPIED') ? occupiedCount : 0));

  const staffChartRevenueData = useMemo(() => {
    const months = Array.from({ length: 12 }, (_, idx) => ({ month: `T${idx + 1}`, revenue: 0, target: 0 }));
    if (staffHouseCodes.length === 0) return months;
    const targetYear = String(billingMonth || '').slice(0, 4) || String(new Date().getFullYear());
    for (const inv of allInvoices || []) {
      if (inv.status !== 'PAID') continue;
      if (!String(inv.monthKey || '').startsWith(targetYear)) continue;
      if (!invoiceBelongsToStaff(inv)) continue;
      const mIdx = Number(String(inv.monthKey).split('-')[1]) - 1;
      if (mIdx >= 0 && mIdx < 12) {
        months[mIdx].revenue += Number(inv.total || 0);
      }
    }
    return months;
  }, [allInvoices, billingMonth, rooms, staffHouseCodes]);

  const staffCheckoutRequests = useMemo(() => {
    if (staffHouseCodes.length === 0) return [];
    return (roomRequests || []).filter((r) => {
      if (r.type !== 'CHECKOUT' && r.type !== 'RETURN') return false;
      const targetId = r.targetRoomId ?? r.currentRoomId;
      const rHouse = r.houseCode || (targetId != null ? (rooms || []).find((rm) => String(rm.id) === String(targetId))?.houseCode : null);
      return rHouse && staffHouseCodes.includes(rHouse);
    });
  }, [roomRequests, rooms, staffHouseCodes]);

  const dedupeCheckoutRequests = (list) => {
    const seen = new Set();
    return list.filter((r) => {
      const key = r.contractId != null
        ? `contract:${r.contractId}`
        : `room:${r.targetRoomId || r.targetRoom || r.currentRoom || r.id}:tenant:${r.tenantId || r.tenant || ''}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  };

  const readyCheckoutRequests = dedupeCheckoutRequests(
    staffCheckoutRequests.filter(
      (r) => r.status === 'ROOMMATES_APPROVED' || r.status === 'PENDING'
    )
  );

  const openTicketsCount = staffHouseCodes.length === 0 ? 0 : tickets.filter((t) => {
    const ticketHouse = t.houseCode || (t.roomId != null ? (rooms || []).find((r) => String(r.id) === String(t.roomId))?.houseCode : null);
    if (!ticketHouse || !staffHouseCodes.includes(ticketHouse)) return false;
    return t.status !== 'RESOLVED' && t.status !== 'CLOSED';
  }).length;

  return (
    <div className="space-y-6 page-enter">
      {/* Header Bento Banner */}
      <div className="bento-card p-6 sm:p-7 bg-white border border-slate-200/90 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="status-pill status-pill-indigo">
              <Sparkles className="w-3 h-3 text-indigo-600" />
              <span>{staffManageableHouses.length > 1 ? 'Chuỗi Cơ Sở Vận Hành' : 'Cơ Sở Vận Hành Chi Nhánh'}</span>
            </span>
            <span className="status-pill status-pill-success">
              <span className="pulse-dot-green shrink-0" />
              <span>Hệ Thống Trực Tuyến</span>
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
            {staffManageableHouses.length > 1
              ? `Tổng Quan Chuỗi: ${user?.fullName || user?.username || 'Quản lý cơ sở'} (${staffManageableHouses.length} Cơ Sở)`
              : `Tổng Quan Vận Hành: ${staffManageableHouses[0]?.name || user?.houseName || 'Chưa có cơ sở'}`}
          </h1>
          <p className="text-slate-500 text-xs sm:text-sm">
            {staffManageableHouses.length > 1
              ? `Quản lý vận hành ${staffManageableHouses.map((h) => h.code).join(', ')} • Quy mô: ${totalRooms} phòng • Phụ trách: ${user?.fullName || user?.username || 'Quản lý cơ sở'}`
              : `Quản lý trực tiếp chi nhánh ${staffManageableHouses[0]?.code || user?.houseCode || '—'} • Phụ trách: ${user?.fullName || user?.username || 'Quản lý cơ sở'}`}
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <Link
            to="/rooms"
            className="btn-press flex items-center gap-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-2xl shadow-sm transition-all"
          >
            <PlusCircle className="w-4 h-4 text-indigo-400" />
            <span>Sơ Đồ Phòng</span>
          </Link>
          <Link
            to="/meters"
            className="btn-press btn-shimmer flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white text-xs font-bold rounded-2xl shadow-md shadow-purple-600/20 transition-all"
          >
            <Zap className="w-4 h-4" />
            <span>Chốt Điện Nước (AI)</span>
          </Link>
        </div>
      </div>

      {/* THÔNG BÁO KHI CHỦ TRỌ MỚI CHƯA CÓ CƠ SỞ */}
      {staffManageableHouses.length === 0 && (
        <div className="p-5 bg-indigo-50/70 border border-indigo-200 rounded-3xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h4 className="font-extrabold text-sm text-indigo-950">Bạn chưa có cơ sở nhà trọ nào</h4>
            <p className="text-xs text-indigo-700 mt-0.5">
              Hãy tạo cơ sở nhà trọ đầu tiên để bắt đầu quản lý phòng, chỉ số điện nước và khách thuê.
            </p>
          </div>
          <Link
            to="/houses"
            className="btn-press px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs shadow-sm transition-all shrink-0 text-center"
          >
            + Tạo Cơ Sở Đầu Tiên
          </Link>
        </div>
      )}

      {/* CẢNH BÁO ĐƠN TRẢ PHÒNG CHỜ NGHIỆM THU */}
      {readyCheckoutRequests.length > 0 && (
        <div className="p-5 bg-gradient-to-r from-rose-500/10 via-amber-500/10 to-rose-500/10 border-2 border-rose-400 rounded-3xl flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm animate-fadeIn">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-rose-600 text-white flex items-center justify-center font-bold text-lg shrink-0 shadow-sm">
              🚨
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h4 className="font-extrabold text-sm text-rose-950">
                  Có {readyCheckoutRequests.length} Đơn Trả Phòng Cần Nghiệm Thu Thiết Bị & Tất Toán Cọc
                </h4>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-200 text-rose-800">
                  Chờ Nghiệm Thu
                </span>
              </div>
              <p className="text-xs text-rose-800 mt-1 leading-relaxed">
                Khách phòng <strong>{readyCheckoutRequests.map((r) => r.targetRoom || r.currentRoom).join(', ')}</strong> ({readyCheckoutRequests[0]?.tenant || 'Khách thuê'}) đã nộp đơn và được bạn cùng phòng duyệt 100%. Vui lòng kiểm kê cơ sở vật chất để hoàn tất thủ tục trả phòng!
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Link
              to={`/rooms?action=review-requests&requestId=${readyCheckoutRequests[0]?.id}`}
              className="px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl text-xs transition-all shadow-md shadow-rose-600/20 btn-press cursor-pointer flex items-center gap-1.5"
            >
              <span>Kiểm Kê & Nghiệm Thu Ngay</span>
              <ArrowUpRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      )}

      {/* 4 Stat Bento Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {/* Card 1: Tổng số phòng */}
        <div className="bento-card p-5 space-y-3 stagger-item stagger-1 hover:shadow-lg hover:-translate-y-1 transition-all duration-300">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Tổng Số Phòng</span>
            <div className="w-10 h-10 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold ring-1 ring-indigo-500/10">
              <Home className="w-5 h-5" />
            </div>
          </div>
          <div className="flex items-baseline justify-between">
            <span className="text-3xl font-black text-slate-900 tracking-tight">{totalRooms}</span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-lg border border-emerald-200 flex items-center gap-1">
              <TrendingUp className="w-3.5 h-3.5" />
              <span>{occupancyRate}% Lấp đầy</span>
            </span>
          </div>
          <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
            <div className="bg-indigo-600 h-1.5 rounded-full" style={{ width: `${occupancyRate}%` }} />
          </div>
        </div>

        {/* Card 2: Khách đang thuê */}
        <div className="bento-card p-5 space-y-3 stagger-item stagger-2 hover:shadow-lg hover:-translate-y-1 transition-all duration-300">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Khách Đang Thuê</span>
            <div className="w-10 h-10 rounded-2xl bg-purple-50 text-purple-600 flex items-center justify-center font-bold ring-1 ring-purple-500/10">
              <Users className="w-5 h-5" />
            </div>
          </div>
          <div className="flex items-baseline justify-between">
            <span className="text-3xl font-black text-slate-900 tracking-tight">
              {activeTenantsCount}
            </span>
            <span className="text-xs font-bold text-purple-600 bg-purple-50 px-2 py-0.5 rounded-lg border border-purple-200">
              {activeTenantsCount > 0 ? `${activeTenantsCount} khách – ${occupiedCount} phòng` : 'Chưa có khách'}
            </span>
          </div>
          <p className="text-[11px] text-slate-400">
            {activeTenantsCount > 0 ? 'Đã xác thực CCCD & ký hợp đồng số' : 'Chưa có hợp đồng thuê hoạt động'}
          </p>
        </div>

        {/* Card 3: Doanh thu tháng */}
        <div className="bento-card p-5 space-y-3 stagger-item stagger-3 hover:shadow-lg hover:-translate-y-1 transition-all duration-300">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Doanh Thu {billingMonthLabel}</span>
            <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold ring-1 ring-emerald-500/10">
              <DollarSign className="w-5 h-5" />
            </div>
          </div>
          <div className="flex items-baseline justify-between">
            <span className="text-3xl font-black text-slate-900 font-mono tracking-tight">
              {monthlyPaidRevenue > 0 ? `${(monthlyPaidRevenue / 1000000).toFixed(1)}M` : '0 ₫'}
            </span>
            {revenueMoMPercent != null ? (
              <span className={`text-xs font-bold px-2 py-0.5 rounded-lg border flex items-center gap-1 ${
                revenueMoMPercent >= 0
                  ? 'text-emerald-600 bg-emerald-50 border-emerald-200'
                  : 'text-rose-600 bg-rose-50 border-rose-200'
              }`}>
                <ArrowUpRight className="w-3.5 h-3.5" />
                <span>{revenueMoMPercent >= 0 ? `+${revenueMoMPercent}%` : `${revenueMoMPercent}%`} MoM</span>
              </span>
            ) : (
              <span className="text-xs font-bold text-slate-500 bg-slate-50 px-2 py-0.5 rounded-lg border border-slate-200">
                {staffPaidInvoices.length} HĐ đã thu
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-400">
            {monthlyPaidRevenue > 0
              ? `Thực thu: ${monthlyPaidRevenue.toLocaleString('vi-VN')} ₫`
              : 'Chưa có hóa đơn thực thu trong kỳ'}
          </p>
        </div>

        {/* Card 4: Hóa đơn chờ thu */}
        <div className="bento-card p-5 space-y-3 stagger-item stagger-4 hover:shadow-lg hover:-translate-y-1 transition-all duration-300">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Hóa Đơn Chờ Thu</span>
            <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold ring-1 ring-amber-500/10">
              <Receipt className="w-5 h-5" />
            </div>
          </div>
          <div className="flex items-baseline justify-between">
            <span className="text-3xl font-black text-slate-900 tracking-tight">{unpaidCount}</span>
            <span className="text-xs font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-lg border border-amber-200">
              {pendingMeterCount} chờ chốt Đ/N
            </span>
          </div>
          <p className="text-[11px] text-slate-400">Cập nhật SePay VietQR tức thì</p>
        </div>
      </div>

      {/* Bento Analytics Grid: Dòng Tiền & Tỷ Lệ Lấp Đầy */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Biểu Đồ Doanh Thu Chuỗi (Col Span 2) */}
        <div className="lg:col-span-2 bento-card p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-indigo-600" />
                <span>Dòng Tiền & Tăng Trưởng Doanh Thu Chuỗi</span>
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">Doanh thu thực thu theo từng tháng (Đơn vị: VNĐ)</p>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-md bg-indigo-600" />
                <span className="font-semibold text-slate-600">Thực thu</span>
              </div>
            </div>
          </div>

          <div className="h-72 w-full pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={staffChartRevenueData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="revGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6366f1" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#6366f1" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="month" stroke="#94a3b8" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis stroke="#94a3b8" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(v) => `${v / 1000000}M`} />
                <Tooltip content={<CustomChartTooltip />} />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  stroke="#6366f1"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#revGradient)"
                  isAnimationActive={true}
                  animationDuration={1400}
                  animationEasing="ease-out"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Tỷ Lệ Lấp Đầy & Tình Trạng Phòng (Col Span 1) */}
        <div className="bento-card p-6 space-y-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <PieChartIcon className="w-4 h-4 text-purple-600" />
              <span>Cơ Cấu Tình Trạng Phòng</span>
            </h2>
            <span className="text-xs text-slate-400 font-semibold">Tổng: {totalRooms} phòng</span>
          </div>

          <div className="h-52 relative flex items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={roomStatusData}
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={84}
                  paddingAngle={4}
                  dataKey="value"
                  isAnimationActive={true}
                  animationDuration={1200}
                  animationEasing="ease-out"
                >
                  {roomStatusData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(val, name) => [`${val} phòng`, name]}
                  contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '1rem', color: '#fff', fontSize: '12px' }}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute flex flex-col items-center justify-center pointer-events-none">
              <span className="text-2xl font-black text-slate-900 tracking-tight">{occupancyRate}%</span>
              <span className="text-[11px] text-slate-400 font-medium">Lấp đầy</span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center pt-2 border-t border-slate-100">
            {roomStatusData.map((s) => (
              <div key={s.name} className="bg-slate-50/80 p-2.5 rounded-xl border border-slate-200/60">
                <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500 font-medium">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: s.color }} />
                  <span>{s.name}</span>
                </div>
                <div className="font-bold text-slate-900 text-sm mt-0.5">{s.value}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Row 3: Phím Tắt Nghiệp Vụ & Cảnh Báo Vận Hành */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Phím Tắt Nghiệp Vụ Nhanh Chi Nhánh */}
        <div className="lg:col-span-2 bento-card p-6 space-y-4">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Layers className="w-4 h-4 text-indigo-600" />
            <span>Phím Tắt Nghiệp Vụ Vận Hành Cơ Sở</span>
          </h3>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Link
              to="/meters"
              className="p-4 bg-slate-50/80 hover:bg-indigo-50/50 border border-slate-200/70 hover:border-indigo-300 rounded-2xl transition-all group"
            >
              <div className="w-10 h-10 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center mb-3 group-hover:scale-110 transition-transform">
                <Zap className="w-5 h-5" />
              </div>
              <div className="font-bold text-slate-900 text-xs">Chốt Điện Nước</div>
              <div className="text-[11px] text-slate-400 mt-0.5">Nhận diện OCR camera</div>
            </Link>

            <Link
              to="/rooms"
              className="p-4 bg-slate-50/80 hover:bg-indigo-50/50 border border-slate-200/70 hover:border-indigo-300 rounded-2xl transition-all group"
            >
              <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center mb-3 group-hover:scale-110 transition-transform">
                <Home className="w-5 h-5" />
              </div>
              <div className="font-bold text-slate-900 text-xs">Sơ Đồ Phòng</div>
              <div className="text-[11px] text-slate-400 mt-0.5">Phân tầng & trạng thái</div>
            </Link>

            <Link
              to="/tenants"
              className="p-4 bg-slate-50/80 hover:bg-indigo-50/50 border border-slate-200/70 hover:border-indigo-300 rounded-2xl transition-all group"
            >
              <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center mb-3 group-hover:scale-110 transition-transform">
                <Users className="w-5 h-5" />
              </div>
              <div className="font-bold text-slate-900 text-xs">Quản Lý Cư Dân</div>
              <div className="text-[11px] text-slate-400 mt-0.5">Định danh & KYC CCCD</div>
            </Link>

            <Link
              to="/invoices"
              className="p-4 bg-slate-50/80 hover:bg-indigo-50/50 border border-slate-200/70 hover:border-indigo-300 rounded-2xl transition-all group"
            >
              <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center mb-3 group-hover:scale-110 transition-transform">
                <Receipt className="w-5 h-5" />
              </div>
              <div className="font-bold text-slate-900 text-xs">Hóa Đơn & Thu Phí</div>
              <div className="text-[11px] text-slate-400 mt-0.5">Webhook SePay & VietQR</div>
            </Link>
          </div>
        </div>

        {/* Trạng Thái Vận Hành & Cảnh Báo (Col Span 1) */}
        <div className="bento-card p-6 space-y-4">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600" />
            <span>Cảnh Báo Vận Hành</span>
          </h3>

          <div className="space-y-2.5 text-xs">
            <Link
              to="/meters"
              className="p-3 bg-amber-50/70 hover:bg-amber-100/80 border border-amber-200/80 rounded-2xl flex items-center justify-between transition-colors cursor-pointer block"
            >
              <div className="flex items-center gap-2.5">
                <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                <span className="text-amber-900 font-semibold">Hóa đơn chờ chốt Đ/N</span>
              </div>
              <span className="font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-lg font-mono">
                {pendingMeterCount} phòng
              </span>
            </Link>

            <Link
              to="/invoices"
              className="p-3 bg-rose-50/70 hover:bg-rose-100/80 border border-rose-200/80 rounded-2xl flex items-center justify-between transition-colors cursor-pointer block"
            >
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span className="text-rose-900 font-semibold">Hóa đơn quá hạn / chưa thu</span>
              </div>
              <span className="font-bold text-rose-800 bg-rose-100 px-2 py-0.5 rounded-lg font-mono">
                {unpaidCount} hóa đơn
              </span>
            </Link>

            <Link
              to="/maintenance"
              className="p-3 bg-indigo-50/70 hover:bg-indigo-100/80 border border-indigo-200/80 rounded-2xl flex items-center justify-between transition-colors cursor-pointer block group"
            >
              <div className="flex items-center gap-2.5">
                <Wrench className="w-4 h-4 text-indigo-600 shrink-0 group-hover:rotate-12 transition-transform" />
                <span className="text-indigo-900 font-semibold group-hover:underline">Yêu cầu bảo trì đang mở</span>
              </div>
              <span className={`font-bold px-2 py-0.5 rounded-lg font-mono ${openTicketsCount > 0 ? 'text-indigo-800 bg-indigo-100' : 'text-slate-600 bg-slate-100'
                }`}>
                {openTicketsCount} sự cố
              </span>
            </Link>

            <Link
              to="/rooms?action=review-requests"
              className="p-3 bg-purple-50/70 hover:bg-purple-100/80 border border-purple-200/80 rounded-2xl flex items-center justify-between transition-colors cursor-pointer block group"
            >
              <div className="flex items-center gap-2.5">
                <LogOut className="w-4 h-4 text-purple-600 shrink-0 group-hover:rotate-12 transition-transform" />
                <span className="text-purple-900 font-semibold group-hover:underline">Đơn trả phòng chờ nghiệm thu</span>
              </div>
              <span className={`font-bold px-2 py-0.5 rounded-lg font-mono ${readyCheckoutRequests.length > 0 ? 'text-purple-800 bg-purple-200' : 'text-slate-600 bg-slate-100'
                }`}>
                {readyCheckoutRequests.length} phòng
              </span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
