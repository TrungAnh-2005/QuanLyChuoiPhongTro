import { useState, useEffect } from 'react';
import {
  Users,
  Plus,
  ShieldCheck,
  Search,
  Lock,
  Key,
  Building2,
  Mail,
  Phone,
  CheckCircle2,
  Clock,
  Sparkles,
  Award,
  Crown,
  X,
  Filter
} from 'lucide-react';
import { useData } from '../../../shared/data/RentalDataContext';
import Modal from '../../../components/shared/Modal';
import CreateLandlordAiModal from '../../../components/landlords/CreateLandlordAiModal';
import { checkKycTrialAbuse, registerKycTrial } from '../../subscriptions/package.rules';

export default function AdminLandlordsPage() {
  const {
    boardingHouses = [],
    landlords = [],
    saasInvoices = [],
    createLandlord,
    toggleLandlordLock,
    updateLandlordPackage,
    resetLandlordPassword,
    landlordProfiles = [],
    verifyLandlordKyc,
    rooms = []
  } = useData() || {};

  // Compute live facilities & rooms for each landlord dynamically
  const getLandlordStats = (landlord) => {
    const myHouses = (boardingHouses || []).filter((h) => {
      const u = (h.managerUsername || h.createdBy || '').toLowerCase();
      const lUser = (landlord.username || '').toLowerCase();
      if (u === lUser) return true;
      if (
        h.manager &&
        landlord.fullName &&
        (h.manager.toLowerCase().includes(landlord.fullName.toLowerCase()) ||
          landlord.fullName.toLowerCase().includes(h.manager.toLowerCase()))
      ) {
        return true;
      }
      if (
        h.managerPhone &&
        landlord.phone &&
        h.managerPhone.replace(/\D/g, '') === landlord.phone.replace(/\D/g, '')
      ) {
        return true;
      }
      return false;
    });

    const houseCount = myHouses.length > 0 ? myHouses.length : (landlord.housesCount ?? 0);
    const houseCodes = myHouses.map((h) => h.code);
    const myRealRooms = (rooms || []).filter((r) => houseCodes.includes(r.houseCode));
    const roomCount =
      myRealRooms.length > 0
        ? myRealRooms.length
        : myHouses.reduce((sum, h) => sum + (Number(h.totalRooms) || 0), 0) || (landlord.roomsCount ?? 0);

    return { myHouses, houseCount, roomCount };
  };

  const [searchTerm, setSearchTerm] = useState('');
  const [filterPackage, setFilterPackage] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState('ALL'); // 'ALL' | 'ACTIVE' | 'LOCKED' | 'TRIAL'
  const [adminTab, setAdminTab] = useState('ACCOUNTS'); // 'ACCOUNTS' | 'KYC'
  const [showAddModal, setShowAddModal] = useState(false);
  const [showAiModal, setShowAiModal] = useState(false);
  const [resetPwdLandlord, setResetPwdLandlord] = useState(null);
  const [customPwdInput, setCustomPwdInput] = useState('');
  const [detailLandlord, setDetailLandlord] = useState(null);
  const [lockConfirmLandlord, setLockConfirmLandlord] = useState(null);

  const handleOpenResetPassword = (landlord) => {
    setResetPwdLandlord(landlord);
    setCustomPwdInput('TroVietAdmin@' + Math.floor(1000 + Math.random() * 9000));
  };

  const handleConfirmResetPassword = async (e) => {
try {

    e.preventDefault();
    if (!resetPwdLandlord) return;
    if (resetLandlordPassword) {
      await resetLandlordPassword(resetPwdLandlord.id, customPwdInput);
    }
    showToast(`🔑 Đã cấp lại mật khẩu cho Chủ trọ ${resetPwdLandlord.fullName}! Mật khẩu tạm: ${customPwdInput}`);
    setResetPwdLandlord(null);

} catch (error) { window.dispatchEvent(new CustomEvent("rental:api-error", {detail:error.message})); return {success:false,error:error.message}; }
};

  const [selectedLandlordForPackage, setSelectedLandlordForPackage] = useState(null);
  const [toastMessage, setToastMessage] = useState(null);

  const [newLandlord, setNewLandlord] = useState({
    fullName: '',
    username: '',
    email: '',
    phone: '',
    password: '',
    packageCode: 'BASIC',
    identityCard: '',
    birthDate: '1988-08-15',
    issueDate: '2021-04-20',
    issuePlace: 'Cục Cảnh sát QLHC về TTXH',
    permanentAddress: '',
    taxCode: ''
  });

  const showToast = (msg, type = 'SUCCESS') => {
    setToastMessage({ msg, type });
    setTimeout(() => setToastMessage(null), 3500);
  };

  const handleCreate = async (e) => {
try {

    e.preventDefault();
    if (!newLandlord.fullName || !newLandlord.email || !newLandlord.phone) return;

    if (newLandlord.packageCode === 'TRIAL' || newLandlord.packageCode === 'NONE') {
      const abuseCheck = checkKycTrialAbuse({
        identityCard: newLandlord.identityCard,
        existingLandlords: landlords
      });
      if (abuseCheck.isAbuse) {
        showToast(`Chống gian lận KYC: ${abuseCheck.reason}`, 'WARNING');
        return;
      }
      registerKycTrial({ identityCard: newLandlord.identityCard });
    }

    await createLandlord({
      ...newLandlord,
      username: newLandlord.username || newLandlord.email.split('@')[0]
    });

    setShowAddModal(false);
    setNewLandlord({
      fullName: '',
      username: '',
      email: '',
      phone: '',
      password: '',
      packageCode: 'BASIC',
      identityCard: '',
      birthDate: '1988-08-15',
      issueDate: '2021-04-20',
      issuePlace: 'Cục Cảnh sát QLHC về TTXH',
      permanentAddress: '',
      taxCode: ''
    });

    showToast('Đã tạo tài khoản chủ trọ.');

} catch (error) { window.dispatchEvent(new CustomEvent("rental:api-error", {detail:error.message})); return {success:false,error:error.message}; }
};

  const handleToggleLock = (landlord) => {
    setLockConfirmLandlord(landlord);
  };

  const handleConfirmToggleLock = async () => {
    if (!lockConfirmLandlord) return;
    try {
      const landlord = lockConfirmLandlord;
      const isLocking = landlord.status === 'ACTIVE';
      await toggleLandlordLock(landlord.id);
      setLockConfirmLandlord(null);
      showToast(
        isLocking
          ? `Đã khóa tài khoản Chủ trọ ${landlord.fullName}!`
          : `Đã mở khóa tài khoản ${landlord.fullName}!`
      );
    } catch (error) {
      window.dispatchEvent(new CustomEvent('rental:api-error', { detail: error.message }));
    }
  };

  const handleSavePackage = async (newPackage) => {
try {

    if (!selectedLandlordForPackage) return;
    await updateLandlordPackage(selectedLandlordForPackage.id, newPackage);
    setSelectedLandlordForPackage(null);
    showToast('Cập nhật gói dịch vụ và hạn mức chi nhánh thành công (UC-A04)!');

} catch (error) { window.dispatchEvent(new CustomEvent("rental:api-error", {detail:error.message})); return {success:false,error:error.message}; }
};

  const filteredLandlords = (landlords || []).filter((l) => {
    const matchSearch =
      (l.fullName || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (l.email || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (l.phone || '').includes(searchTerm);
    const matchPackage =
      filterPackage === 'ALL' || l.packageCode === filterPackage;
    const pkg = String(l.packageCode || '').toUpperCase();
    const isTrial = !pkg || pkg.includes('TRIAL') || pkg.includes('NONE');
    const matchStatus =
      filterStatus === 'ALL'
        ? true
        : filterStatus === 'ACTIVE'
          ? l.status === 'ACTIVE'
          : filterStatus === 'LOCKED'
            ? l.status === 'LOCKED'
            : isTrial;
    return matchSearch && matchPackage && matchStatus;
  });

  const activeCount = landlords.filter((l) => l.status === 'ACTIVE').length;
  const lockedCount = landlords.filter((l) => l.status === 'LOCKED').length;
  const totalFacilities = boardingHouses.length > 0
    ? boardingHouses.length
    : landlords.reduce((acc, l) => acc + getLandlordStats(l).houseCount, 0);
  const totalRoomsCount = (rooms && rooms.length > 0)
    ? rooms.length
    : boardingHouses.reduce((acc, h) => acc + (Number(h.totalRooms) || 0), 0);
  const pendingKycCount = landlordProfiles.filter((p) => p.kycStatus === 'PENDING').length;
  const hasActivePackages = landlords.some(
    (l) => l.packageCode && l.packageCode !== 'NONE' && l.packageCode !== 'TRIAL'
  );

  return (
    <div className="space-y-6 page-enter">
      {/* Toast Alert */}
      {toastMessage && (
        <div className="fixed top-6 right-6 z-50 flex items-center gap-2.5 px-4 py-3 bg-slate-900/95 text-white rounded-2xl shadow-2xl border border-slate-700 text-xs font-bold backdrop-blur-xl animate-bounce">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage.msg}</span>
        </div>
      )}

      {/* Header Bento Banner */}
      <div className="bento-card p-6 sm:p-7 bg-white border border-slate-200/90 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="status-pill status-pill-indigo">
              <Crown className="w-3 h-3 text-indigo-600" />
              <span>Multi-Tenant SaaS Platform</span>
            </span>
            <span className="status-pill status-pill-success">
              <ShieldCheck className="w-3 h-3 text-emerald-600" />
              <span>Định Danh KYC CCCD Chuẩn Pháp Lý</span>
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
            Quản Lý Đối Tác Chủ Trọ & Gói Dịch Vụ SaaS
          </h1>
          <p className="text-slate-500 text-xs sm:text-sm max-w-2xl">
            Quản trị đối tác chủ trọ, duyệt định danh KYC CCCD và kiểm soát hạn mức quy mô cơ sở theo gói dịch vụ bản quyền.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            onClick={() => setShowAiModal(true)}
            className="btn-press btn-shimmer flex items-center justify-center gap-2 px-5 py-3 bg-gradient-to-r from-indigo-600 via-purple-600 to-teal-600 hover:from-indigo-700 hover:to-teal-700 text-white text-xs sm:text-sm font-black rounded-2xl shadow-lg shadow-indigo-600/25 transition-all shrink-0 cursor-pointer"
          >
            <Sparkles className="w-4 h-4 text-amber-300" />
            <span>⚡ Thêm Chủ Trọ Bằng AI OCR (CCCD)</span>
          </button>
          <button
            onClick={() => setShowAddModal(true)}
            className="btn-press flex items-center justify-center gap-1.5 px-4 py-3 bg-white/90 hover:bg-white text-slate-800 text-xs sm:text-sm font-bold rounded-2xl border border-slate-200 shadow-xs transition-all shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Thủ Công</span>
          </button>
        </div>
      </div>

      {/* Top 3 Bento KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <div className="bento-card p-5 space-y-3 stagger-item stagger-1 hover:shadow-lg hover:-translate-y-1 transition-all duration-300">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">
              Tổng Đối Tác Chủ Trọ
            </span>
            <div className="w-10 h-10 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold ring-1 ring-indigo-500/10">
              <Users className="w-5 h-5" />
            </div>
          </div>
          <div className="flex items-baseline justify-between">
            <div className="text-3xl font-black text-slate-900 tracking-tight">{landlords.length}</div>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-lg border border-emerald-200">
              {activeCount} đang hoạt động
            </span>
          </div>
          <div className="text-xs text-slate-400 pt-1 border-t border-slate-100 flex items-center justify-between">
            <span>Trạng thái tài khoản:</span>
            <span className={lockedCount > 0 ? "text-rose-600 font-bold" : "text-slate-600 font-medium"}>
              {lockedCount > 0 ? `${lockedCount} bị tạm khóa` : '100% Hoạt động tốt'}
            </span>
          </div>
        </div>

        <div className="bento-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">
              Tổng Cơ Sở Vận Hành
            </span>
            <div className="w-10 h-10 rounded-2xl bg-purple-50 text-purple-600 flex items-center justify-center font-bold ring-1 ring-purple-500/10">
              <Building2 className="w-5 h-5" />
            </div>
          </div>
          <div className="flex items-baseline justify-between">
            <div className="text-3xl font-black text-slate-900 tracking-tight">{totalFacilities} cơ sở</div>
            <span className="text-xs font-bold text-purple-600 bg-purple-50 px-2 py-0.5 rounded-lg border border-purple-200">
              {totalRoomsCount} phòng toàn sàn
            </span>
          </div>
          <div className="text-xs text-slate-400 pt-1 border-t border-slate-100 flex items-center justify-between">
            <span>Mô hình phân tán:</span>
            <span className="text-slate-700 font-semibold">Multi-tenant Cloud</span>
          </div>
        </div>

        <div className="bento-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">
              Gói Dịch Vụ SaaS
            </span>
            <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold ring-1 ring-amber-500/10">
              <Award className="w-5 h-5" />
            </div>
          </div>
          <div className="flex items-baseline justify-between">
            <div className="text-2xl font-black text-slate-900 tracking-tight">
              {hasActivePackages || totalFacilities > 0 ? "PRO & ENTERPRISE" : "CHƯA ĐĂNG KÝ GÓI"}
            </div>
            <span
              className={`text-xs font-bold px-2 py-0.5 rounded-lg border ${
                hasActivePackages || totalFacilities > 0
                  ? "bg-blue-50 text-blue-600 border-blue-200"
                  : "bg-amber-50 text-amber-700 border-amber-200"
              }`}
            >
              {hasActivePackages || totalFacilities > 0 ? "Tự động gia hạn" : "Chưa kích hoạt"}
            </span>
          </div>
          <div className="text-xs text-slate-400 pt-1 border-t border-slate-100 flex items-center justify-between">
            <span>Hạn mức mở rộng:</span>
            <span className="text-slate-700 font-semibold">
              {hasActivePackages || totalFacilities > 0 ? "Không giới hạn" : "0 cơ sở"}
            </span>
          </div>
        </div>
      </div>

      {/* Tab Switcher: Modern Bento Segmented Control */}
      <div className="flex flex-wrap items-center gap-2 p-1.5 bg-slate-200/60 rounded-2xl w-fit backdrop-blur-md">
        <button
          onClick={() => setAdminTab('ACCOUNTS')}
          className={`btn-press px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
            adminTab === 'ACCOUNTS'
              ? 'bg-white text-indigo-700 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Tài Khoản & Gói Cước ({landlords.length})</span>
        </button>

        <button
          onClick={() => setAdminTab('KYC')}
          className={`btn-press px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
            adminTab === 'KYC'
              ? 'bg-white text-indigo-700 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <ShieldCheck className="w-4 h-4" />
          <span>Thẩm Định Hồ Sơ CCCD & KYC (UC-A01)</span>
          {pendingKycCount > 0 && (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-500 text-white animate-pulse">
              {pendingKycCount} mới
            </span>
          )}
        </button>
      </div>

      {adminTab === 'KYC' ? (
        /* KYC Management Bento Card */
        <div className="bento-card overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/50">
            <div>
              <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-indigo-600" />
                <span>Hồ Sơ Định Danh Căn Cước Công Dân (CCCD) Chủ Trọ</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Xác minh danh tính 12 số CCCD, đối chiếu ảnh chụp 2 mặt và mã số thuế theo quy chuẩn pháp lý.
              </p>
            </div>
            <span className="status-pill status-pill-indigo self-start sm:self-auto">
              Tổng số: {landlordProfiles.length} hồ sơ
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/80 text-slate-400 uppercase font-bold tracking-wider text-[11px] border-b border-slate-100">
                <tr>
                  <th className="py-3.5 px-5">Chủ Trọ</th>
                  <th className="py-3.5 px-4">Số CCCD (12 số) & Ngày cấp</th>
                  <th className="py-3.5 px-4">Thường Trú & MST</th>
                  <th className="py-3.5 px-4">Ảnh CCCD 2 Mặt</th>
                  <th className="py-3.5 px-4">Trạng Thái KYC</th>
                  <th className="py-3.5 px-5 text-right">Thao Tác Thẩm Định</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                {landlordProfiles.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-4 px-5">
                      <div className="font-bold text-slate-900 text-sm">{p.landlordName || p.fullName || 'Chưa cập nhật'}</div>
                      <div className="text-slate-500 font-mono text-[11px] mt-0.5">{p.landlordPhone || p.phone || 'Chưa có SĐT'}</div>
                      <div className="text-slate-400 text-[11px]">ID: #{p.landlordId || p.id}</div>
                    </td>

                    <td className="py-4 px-4">
                      <div className="font-mono font-bold text-indigo-700 text-sm">{p.identityCard}</div>
                      <div className="text-slate-500 text-[11px]">Cấp: {p.issueDate} tại {p.issuePlace}</div>
                      <div className="text-slate-400 text-[11px]">Ngày sinh: {p.birthDate}</div>
                    </td>

                    <td className="py-4 px-4 max-w-xs">
                      <div className="text-slate-800 line-clamp-2">{p.permanentAddress}</div>
                      <div className="text-slate-500 font-mono text-[11px] mt-0.5">MST: {p.taxCode}</div>
                    </td>

                    <td className="py-4 px-4">
                      <div className="flex items-center gap-1.5">
                        <span className="px-2 py-0.5 bg-indigo-50 text-indigo-700 rounded-lg text-[10px] font-semibold border border-indigo-200">
                          Mặt trước
                        </span>
                        <span className="px-2 py-0.5 bg-indigo-50 text-indigo-700 rounded-lg text-[10px] font-semibold border border-indigo-200">
                          Mặt sau
                        </span>
                      </div>
                    </td>

                    <td className="py-4 px-4">
                      <span className={`px-2.5 py-1 rounded-full font-bold text-[11px] inline-flex items-center gap-1 ${
                        p.kycStatus === 'VERIFIED'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : p.kycStatus === 'REJECTED'
                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                          : 'bg-amber-50 text-amber-700 border border-amber-200 animate-pulse'
                      }`}>
                        {p.kycStatus === 'VERIFIED' ? '✓ Đã xác minh' : p.kycStatus === 'REJECTED' ? '✕ Bị từ chối' : '⏳ Chờ duyệt KYC'}
                      </span>
                      {p.rejectionReason && (
                        <div className="text-rose-600 text-[10px] mt-1 max-w-[150px] truncate" title={p.rejectionReason}>
                          Lý do: {p.rejectionReason}
                        </div>
                      )}
                    </td>

                    <td className="py-4 px-5 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {p.kycStatus === 'PENDING' && (
                          <>
                            <button
                              onClick={async () => {
try {

                                await verifyLandlordKyc(p.id, 'VERIFIED');
                                showToast(`Đã xác minh KYC thành công cho chủ trọ ${p.landlordName || p.fullName}!`);

} catch (error) { window.dispatchEvent(new CustomEvent("rental:api-error", {detail:error.message})); return {success:false,error:error.message}; }
}}
                              className="btn-press px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer"
                            >
                              Duyệt KYC
                            </button>

                            <button
                              onClick={async () => {
try {

                                const reason = window.prompt('Nhập lý do từ chối hồ sơ KYC:');
                                if (reason !== null) {
                                  await verifyLandlordKyc(p.id, 'REJECTED', reason || 'Ảnh CCCD mờ hoặc thông tin không trùng khớp');
                                  showToast(`Đã từ chối hồ sơ KYC của ${p.landlordName || p.fullName}!`, 'WARNING');
                                }

} catch (error) { window.dispatchEvent(new CustomEvent("rental:api-error", {detail:error.message})); return {success:false,error:error.message}; }
}}
                              className="btn-press px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-bold transition cursor-pointer"
                            >
                              Từ chối
                            </button>
                          </>
                        )}

                        {p.kycStatus === 'VERIFIED' && (
                          <button
                            onClick={async () => {
try {

                              const reason = window.prompt('Nhập lý do thu hồi xác minh hồ sơ KYC này:');
                              if (reason !== null) {
                                await verifyLandlordKyc(p.id, 'REJECTED', reason || 'Thu hồi xác minh do thông tin cần kiểm tra lại');
                                showToast(`Đã thu hồi xác minh của ${p.landlordName || p.fullName}!`, 'WARNING');
                              }

} catch (error) { window.dispatchEvent(new CustomEvent("rental:api-error", {detail:error.message})); return {success:false,error:error.message}; }
}}
                            className="btn-press px-2.5 py-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg text-[11px] font-semibold transition cursor-pointer"
                            title="Hủy/Thu hồi xác minh khi cần thiết"
                          >
                            Thu hồi
                          </button>
                        )}

                        {p.kycStatus === 'REJECTED' && (
                          <button
                            onClick={async () => {
try {

                              await verifyLandlordKyc(p.id, 'VERIFIED');
                              showToast(`Đã duyệt lại KYC thành công cho chủ trọ ${p.landlordName || p.fullName}!`);

} catch (error) { window.dispatchEvent(new CustomEvent("rental:api-error", {detail:error.message})); return {success:false,error:error.message}; }
}}
                            className="btn-press px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-bold transition cursor-pointer"
                          >
                            Duyệt lại
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Filter and Landlords Table (ACCOUNTS TAB) */
        <div className="bento-card overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3 bg-slate-50/50">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Tìm chủ trọ, SĐT, Email..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:border-indigo-500 shadow-2xs"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <Filter className="w-4 h-4 text-slate-400" />
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 focus:outline-none focus:border-indigo-500 cursor-pointer shadow-2xs"
              >
                <option value="ALL">Mọi Trạng Thái</option>
                <option value="ACTIVE">Đang Hoạt Động</option>
                <option value="LOCKED">Đang Khóa</option>
                <option value="TRIAL">Dùng Thử / Chưa Mua Gói</option>
              </select>
              <select
                value={filterPackage}
                onChange={(e) => setFilterPackage(e.target.value)}
                className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 focus:outline-none focus:border-indigo-500 cursor-pointer shadow-2xs"
              >
                <option value="ALL">Tất Cả Các Gói</option>
                <option value="BASIC">Gói Cơ Bản (Max 2 Cơ Sở)</option>
                <option value="PRO">Gói Chuyên Nghiệp (Vô Hạn)</option>
                <option value="ENTERPRISE">Gói Doanh Nghiệp (Có AI OCR)</option>
              </select>
            </div>
          </div>

          {/* Landlords Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/80 text-slate-400 uppercase font-bold tracking-wider text-[11px] border-b border-slate-100">
                <tr>
                  <th className="py-3.5 px-5">Chủ Trọ & Tài Khoản</th>
                  <th className="py-3.5 px-4">Liên Hệ</th>
                  <th className="py-3.5 px-4">Gói Dịch Vụ & Hạn Mức</th>
                  <th className="py-3.5 px-4">Quy Mô (Cơ Sở & Phòng)</th>
                  <th className="py-3.5 px-4">Trạng Thái</th>
                  <th className="py-3.5 px-5 text-right">Thao Tác Admin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                {filteredLandlords.map((landlord) => (
                  <tr key={landlord.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-4 px-5">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-indigo-500/15 via-purple-500/15 to-blue-500/15 text-indigo-700 font-black flex items-center justify-center text-sm border border-indigo-200/80">
                          {landlord.fullName.charAt(0)}
                        </div>
                        <div>
                          <div className="font-bold text-slate-900 text-sm">
                            {landlord.fullName}
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                            Username: <span className="text-indigo-600 font-bold">{landlord.username}</span> • ID #{landlord.id}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="py-4 px-4">
                      <div className="space-y-0.5 text-xs">
                        <div className="flex items-center gap-1.5 text-slate-700 font-medium">
                          <Phone className="w-3.5 h-3.5 text-slate-400" />
                          <span>{landlord.phone}</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-slate-400 text-[11px]">
                          <Mail className="w-3.5 h-3.5 text-slate-300" />
                          <span>{landlord.email}</span>
                        </div>
                      </div>
                    </td>

                    <td className="py-4 px-4">
                      <div className="space-y-1">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-bold text-[10px] ${
                            landlord.packageCode === 'ENTERPRISE'
                              ? 'bg-amber-50 text-amber-800 border border-amber-200'
                              : landlord.packageCode === 'PRO'
                              ? 'bg-purple-50 text-purple-800 border border-purple-200'
                              : 'bg-blue-50 text-blue-800 border border-blue-200'
                          }`}
                        >
                          <Award className="w-3 h-3" />
                          <span>{landlord.subscriptionPackage}</span>
                        </span>
                        <div className="text-[10px] text-slate-400">
                          Hạn mức:{' '}
                          <strong className="text-slate-700">
                            {landlord.maxHousesLimit > 100
                              ? 'Không giới hạn'
                              : `Tối đa ${landlord.maxHousesLimit} nhà trọ`}
                          </strong>
                        </div>
                      </div>
                    </td>

                    <td className="py-4 px-4">
                      {(() => {
                        const stats = getLandlordStats(landlord);
                        return (
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                              <Building2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                              <span>{stats.houseCount} cơ sở</span>
                            </div>
                            <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                              <span>{stats.roomCount} phòng trọ</span>
                            </div>
                          </div>
                        );
                      })()}
                    </td>

                    <td className="py-4 px-4">
                      {landlord.status === 'ACTIVE' ? (
                        <span className="status-pill status-pill-success">
                          Hoạt Động
                        </span>
                      ) : landlord.status === 'TRIAL' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 text-xs font-bold border border-amber-200">
                          <Clock className="w-3.5 h-3.5" />
                          <span>Dùng Thử / Chưa Mua Gói</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 text-xs font-bold border border-rose-200">
                          <Lock className="w-3.5 h-3.5" />
                          <span>Đã Khóa</span>
                        </span>
                      )}
                    </td>

                    <td className="py-4 px-5 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        onClick={() => setDetailLandlord(landlord)}
                        className="btn-press px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition cursor-pointer"
                        title="Xem chi tiết cơ sở, KYC & lịch sử thanh toán SaaS"
                      >
                        Chi Tiết
                      </button>

                      <button
                        onClick={() => handleOpenResetPassword(landlord)}
                        className="btn-press px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-700 rounded-xl text-xs font-bold transition border border-amber-200 cursor-pointer inline-flex items-center gap-1"
                        title="Cấp lại mật khẩu cho Chủ trọ (UC-A01)"
                      >
                        <Key className="w-3.5 h-3.5" />
                        <span>Cấp Lại MK</span>
                      </button>

                      <button
                        onClick={() => setSelectedLandlordForPackage(landlord)}
                        className="btn-press px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-xl text-xs font-bold transition border border-indigo-200 cursor-pointer"
                        title="Đổi gói dịch vụ Basic / Pro / Enterprise"
                      >
                        Đổi Gói Cước
                      </button>

                      <button
                        onClick={() => handleToggleLock(landlord)}
                        className={`btn-press px-3 py-1.5 rounded-xl text-xs font-bold transition border cursor-pointer ${
                          landlord.status === 'ACTIVE'
                            ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                            : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                        }`}
                      >
                        {landlord.status === 'ACTIVE' ? 'Khóa' : 'Mở Khóa'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Chi Tiết Chủ Trọ (Cơ Sở + KYC + Hóa Đơn SaaS) */}
      <Modal isOpen={Boolean(detailLandlord)} onClose={() => setDetailLandlord(null)} maxWidth="max-w-2xl">
        {detailLandlord && (() => {
          const stats = getLandlordStats(detailLandlord);
          const profile = landlordProfiles.find(
            p => String(p.userId) === String(detailLandlord.id) || (p.username && p.username === detailLandlord.username)
          );
          const mySaasInvoices = saasInvoices.filter(inv => String(inv.landlordId) === String(detailLandlord.id));
          return (
            <div className="space-y-4 text-xs">
              <div className="flex items-start justify-between pb-3 border-b border-slate-100">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">{detailLandlord.fullName}</h3>
                  <p className="text-slate-500 font-mono mt-0.5">@{detailLandlord.username} • {detailLandlord.email} • {detailLandlord.phone}</p>
                </div>
                <button type="button" onClick={() => setDetailLandlord(null)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80">
                  <div className="text-[11px] text-slate-500">Gói dịch vụ</div>
                  <div className="font-black text-indigo-700 mt-0.5">{detailLandlord.packageCode || 'TRIAL'}</div>
                </div>
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80">
                  <div className="text-[11px] text-slate-500">Quy mô</div>
                  <div className="font-black text-slate-900 mt-0.5">{stats.houseCount} cơ sở • {stats.roomCount} phòng</div>
                </div>
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80">
                  <div className="text-[11px] text-slate-500">Trạng thái KYC</div>
                  <div className="font-black text-slate-900 mt-0.5">{profile?.kycStatus || 'Chưa nộp hồ sơ'}</div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="font-bold text-slate-800">Danh sách cơ sở ({stats.myHouses.length})</div>
                {stats.myHouses.length === 0 ? (
                  <p className="text-slate-400">Chưa có cơ sở nào.</p>
                ) : (
                  <div className="space-y-1.5 max-h-36 overflow-y-auto">
                    {stats.myHouses.map(h => (
                      <div key={h.id || h.code} className="p-2.5 bg-slate-50 rounded-xl border border-slate-200/70 flex items-center justify-between">
                        <div>
                          <span className="font-bold text-slate-900">{h.code}</span> — {h.name}
                        </div>
                        <span className="px-2 py-0.5 rounded bg-white border border-slate-200 font-bold text-[10px]">{h.status || 'ACTIVE'}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <div className="font-bold text-slate-800">Lịch sử hóa đơn cước SaaS ({mySaasInvoices.length})</div>
                {mySaasInvoices.length === 0 ? (
                  <p className="text-slate-400">Chưa phát sinh hóa đơn cước SaaS.</p>
                ) : (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {mySaasInvoices.map(inv => (
                      <div key={inv.id} className="p-2.5 bg-slate-50 rounded-xl border border-slate-200/70 flex items-center justify-between">
                        <div>
                          <span className="font-bold font-mono text-slate-900">{inv.code}</span>
                          <span className="text-slate-500 ml-2">{inv.packageName || inv.packageCode}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold font-mono text-slate-900">{Number(inv.amount || 0).toLocaleString('vi-VN')} đ</span>
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            inv.status === 'PAID' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                          }`}>{inv.status}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* Modal Xác Nhận Khóa / Mở Khóa Tài Khoản */}
      <Modal isOpen={Boolean(lockConfirmLandlord)} onClose={() => setLockConfirmLandlord(null)} maxWidth="max-w-md">
        {lockConfirmLandlord && (
          <div className="space-y-4 text-xs">
            <h3 className="text-sm font-extrabold text-slate-900">
              {lockConfirmLandlord.status === 'ACTIVE'
                ? `Khóa tài khoản Chủ trọ "${lockConfirmLandlord.fullName}"?`
                : `Mở khóa tài khoản "${lockConfirmLandlord.fullName}"?`}
            </h3>
            <p className="text-slate-600 leading-relaxed">
              {lockConfirmLandlord.status === 'ACTIVE'
                ? 'Toàn bộ phiên đăng nhập của chủ trọ này sẽ bị vô hiệu hóa cho đến khi Admin mở khóa lại.'
                : 'Chủ trọ sẽ được khôi phục quyền đăng nhập và quản lý các cơ sở trực thuộc.'}
            </p>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setLockConfirmLandlord(null)}
                className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-bold cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleConfirmToggleLock}
                className={`px-4 py-2 rounded-xl text-white font-bold cursor-pointer ${
                  lockConfirmLandlord.status === 'ACTIVE' ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {lockConfirmLandlord.status === 'ACTIVE' ? 'Xác Nhận Khóa' : 'Xác Nhận Mở Khóa'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal Thêm Chủ Trọ Bằng AI OCR CCCD */}
      <CreateLandlordAiModal
        isOpen={showAiModal}
        onClose={() => setShowAiModal(false)}
        existingLandlords={landlords}
        onSaveLandlord={async (landlordData) => {
try {

          await createLandlord(landlordData);
          showToast(`Đã thêm thành công Chủ trọ ${landlordData.fullName} qua AI OCR CCCD!`);

} catch (error) { window.dispatchEvent(new CustomEvent("rental:api-error", {detail:error.message})); return {success:false,error:error.message}; }
}}
      />

      {/* Modal Thêm Chủ Trọ Mới */}
      <Modal isOpen={showAddModal} onClose={() => setShowAddModal(false)} maxWidth="max-w-lg">
        <form onSubmit={handleCreate} className="p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h3 className="font-bold text-slate-900 text-base">Thêm Đối Tác Chủ Trọ Mới (ROLE_STAFF)</h3>
            <button
              type="button"
              onClick={() => setShowAddModal(false)}
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Họ và Tên Chủ Trọ *</label>
              <input
                type="text"
                required
                value={newLandlord.fullName}
                onChange={(e) => setNewLandlord({ ...newLandlord, fullName: e.target.value })}
                placeholder="Ví dụ: Lê Thị Thu Ngân"
                className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl font-medium focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Số Điện Thoại *</label>
                <input
                  type="text"
                  required
                  value={newLandlord.phone}
                  onChange={(e) => setNewLandlord({ ...newLandlord, phone: e.target.value })}
                  placeholder="0912.xxx.xxx"
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl font-medium focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Email Kích Hoạt *</label>
                <input
                  type="email"
                  required
                  value={newLandlord.email}
                  onChange={(e) => setNewLandlord({ ...newLandlord, email: e.target.value })}
                  placeholder="landlord@gmail.com"
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl font-medium focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Số CCCD 12 Số *</label>
                <input
                  type="text"
                  value={newLandlord.identityCard}
                  onChange={(e) => setNewLandlord({ ...newLandlord, identityCard: e.target.value })}
                  placeholder="001201019999"
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl font-medium focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Mã Số Thuế (MST)</label>
                <input
                  type="text"
                  value={newLandlord.taxCode}
                  onChange={(e) => setNewLandlord({ ...newLandlord, taxCode: e.target.value })}
                  placeholder="8392019283"
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl font-medium focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Gói Cước Đăng Ký Ban Đầu</label>
              <select
                value={newLandlord.packageCode}
                onChange={(e) => setNewLandlord({ ...newLandlord, packageCode: e.target.value })}
                className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl font-medium focus:outline-none focus:border-indigo-500 cursor-pointer"
              >
                <option value="TRIAL">Gói Dùng Thử (TRIAL 14 Ngày - 1 CS, 10 Phòng - 1 CCCD/1 Lần)</option>
                <option value="BASIC">Gói Cơ Bản (BASIC - Tối đa 2 Cơ sở)</option>
                <option value="PRO">Gói Chuyên Nghiệp (PRO - Không giới hạn cơ sở)</option>
                <option value="ENTERPRISE">Gói Doanh Nghiệp (ENTERPRISE - Kèm AI OCR)</option>
              </select>
            </div>
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddModal(false)}
              className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold text-xs cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="btn-press px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold text-xs shadow-md shadow-indigo-600/20 cursor-pointer"
            >
              Tạo Tài Khoản
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Cập Nhật Gói Cước & Hạn Mức */}
      <Modal isOpen={!!selectedLandlordForPackage} onClose={() => setSelectedLandlordForPackage(null)} maxWidth="max-w-md">
        {selectedLandlordForPackage && (
          <div className="p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-base">Cập Nhật Gói Dịch Vụ SaaS</h3>
              <button
                type="button"
                onClick={() => setSelectedLandlordForPackage(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-600">
              Điều chỉnh hạn mức quy mô và quyền lợi tính năng cho Chủ trọ <strong>{selectedLandlordForPackage.fullName}</strong>.
            </p>

            <div className="space-y-2.5">
              {[
                { code: 'TRIAL', name: 'Gói Dùng Thử (TRIAL 14 Ngày)', limit: '1 cơ sở, 10 phòng (1 CCCD/1 Lần)', price: '0 đ / 14 Ngày' },
                { code: 'BASIC', name: 'Gói Cơ Bản (BASIC)', limit: 'Tối đa 2 cơ sở, 30 phòng', price: '199.000 đ/tháng' },
                { code: 'PRO', name: 'Gói Chuyên Nghiệp (PRO)', limit: 'Không giới hạn cơ sở, Quota 100 phòng', price: '499.000 đ/tháng' },
                { code: 'ENTERPRISE', name: 'Gói Doanh Nghiệp (ENTERPRISE)', limit: 'Toàn bộ tính năng + AI OCR nhận diện đồng hồ', price: '999.000 đ/tháng' }
              ].map((pkg) => (
                <div
                  key={pkg.code}
                  onClick={() => handleSavePackage(pkg.code)}
                  className={`p-3.5 rounded-2xl border transition-all cursor-pointer ${
                    selectedLandlordForPackage.packageCode === pkg.code
                      ? 'border-indigo-500 bg-indigo-50/60 ring-2 ring-indigo-500/20 shadow-xs'
                      : 'border-slate-200 hover:border-indigo-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900 text-xs">{pkg.name}</span>
                    <span className="text-xs font-bold text-indigo-700 font-mono">{pkg.price}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">{pkg.limit}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>

      {/* Modal Cấp Lại Mật Khẩu Chủ Trọ (UC-A01) */}
      <Modal isOpen={!!resetPwdLandlord} onClose={() => setResetPwdLandlord(null)} maxWidth="max-w-md">
        {resetPwdLandlord && (
          <form onSubmit={handleConfirmResetPassword} className="p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center font-bold">
                  <Key className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Cấp Lại Mật Khẩu Chủ Trọ</h3>
                  <span className="text-[11px] text-slate-500 font-medium">Quy chuẩn bảo mật RBAC (UC-A01)</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setResetPwdLandlord(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200/80 space-y-1.5 text-xs text-slate-700">
              <div className="flex justify-between">
                <span className="text-slate-400">Chủ trọ:</span>
                <strong className="text-slate-900">{resetPwdLandlord.fullName}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Tài khoản / SĐT:</span>
                <strong className="text-indigo-700 font-mono">{resetPwdLandlord.phone || resetPwdLandlord.username}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Email:</span>
                <span className="text-slate-600">{resetPwdLandlord.email}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Gói cước:</span>
                <span className="font-bold text-purple-700">{resetPwdLandlord.packageCode || 'PRO'}</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700">Mật khẩu tạm thời mới:</label>
                <button
                  type="button"
                  onClick={() => setCustomPwdInput('TroVietAdmin@' + Math.floor(1000 + Math.random() * 9000))}
                  className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-1 cursor-pointer"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>🎲 Tạo ngẫu nhiên</span>
                </button>
              </div>
              <input
                type="text"
                required
                value={customPwdInput}
                onChange={(e) => setCustomPwdInput(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono font-bold text-indigo-700 focus:outline-none focus:border-indigo-500 shadow-2xs"
              />
              <p className="text-[11px] text-slate-400 leading-tight">
                Hệ thống sẽ kích hoạt cờ yêu cầu Chủ trọ đổi mật khẩu mới trong lần đăng nhập đầu tiên.
              </p>
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetPwdLandlord(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 transition cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="btn-press px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold shadow-md shadow-amber-600/20 transition cursor-pointer flex items-center gap-1.5"
              >
                <Key className="w-3.5 h-3.5" />
                <span>Xác Nhận Cấp Mật Khẩu</span>
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
