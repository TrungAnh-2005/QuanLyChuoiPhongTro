import { useRef, useState } from 'react';
import Modal from '../shared/Modal.jsx';
import CameraCaptureModal from '../shared/CameraCaptureModal.jsx';
import { compressImageToDataUrl } from '../../shared/utils/image.js';
import { AlertCircle, Building2, Camera, Home, ShieldCheck, Trash2, UploadCloud, UserCheck } from 'lucide-react';

export default function ManualTenantModal({ calculateContractEnd, facilities, handleCreateTenant, handleManualRoomChange, manualHouseCode, manualVacantRooms, newTenant, rooms, setManualHouseCode, setNewTenant, setShowModal, showModal, staffManageableHouses, user }) {
  const frontInputRef = useRef(null);
  const backInputRef = useRef(null);
  const [cameraSide, setCameraSide] = useState(null); // null | 'front' | 'back'
  const [processingSide, setProcessingSide] = useState(null);
  const [photoError, setPhotoError] = useState('');

  const handleCccdFile = async (side, file) => {
    if (!file) return;
    setProcessingSide(side);
    setPhotoError('');
    try {
      const dataUrl = await compressImageToDataUrl(file, 1024, 0.8);
      setNewTenant((prev) => ({
        ...prev,
        [side === 'front' ? 'cccdFrontUrl' : 'cccdBackUrl']: dataUrl
      }));
    } catch (err) {
      setPhotoError(err?.message || 'Không thể xử lý ảnh CCCD. Vui lòng chọn ảnh khác.');
    } finally {
      setProcessingSide(null);
    }
  };

  const cccdSides = [
    { key: 'front', label: 'Mặt trước CCCD *', field: 'cccdFrontUrl', ref: frontInputRef, testId: 'manual-cccd-front' },
    { key: 'back', label: 'Mặt sau CCCD *', field: 'cccdBackUrl', ref: backInputRef, testId: 'manual-cccd-back' },
  ];

  return (
    <>
      <Modal isOpen={showModal} onClose={() => setShowModal(false)} maxWidth="max-w-2xl">
        <h2 className="text-lg font-bold text-slate-900 mb-3 flex items-center gap-2">
          <UserCheck className="w-5 h-5 text-purple-600" />
          <span>Tiếp Nhận Khách Thuê Mới (Thủ Công)</span>
        </h2>
        <form onSubmit={handleCreateTenant} className="space-y-3.5 max-h-[78vh] overflow-y-auto pr-1">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Họ và tên khách</label>
            <input
              type="text"
              required
              placeholder="Ví dụ: Hoàng Văn Bảo"
              value={newTenant.fullName}
              onChange={(e) => setNewTenant({ ...newTenant, fullName: e.target.value })}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs text-slate-900 focus:outline-none focus:bg-white focus:border-purple-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Số CCCD / Định danh</label>
              <input
                type="text"
                required
                placeholder="12 chữ số"
                value={newTenant.cccd}
                onChange={(e) => setNewTenant({ ...newTenant, cccd: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:bg-white focus:border-purple-500"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Số điện thoại</label>
              <input
                type="text"
                required
                placeholder="09..."
                value={newTenant.phone}
                onChange={(e) => setNewTenant({ ...newTenant, phone: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:bg-white focus:border-purple-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Quê quán</label>
            <input
              type="text"
              placeholder="Tỉnh/Thành phố (Ví dụ: Nam Định, Hà Tĩnh, Hà Nội...)"
              value={newTenant.hometown}
              onChange={(e) => setNewTenant({ ...newTenant, hometown: e.target.value })}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:bg-white focus:border-purple-500"
            />
          </div>

          {/* Ảnh CCCD 2 mặt bắt buộc để lưu hồ sơ & xuất PDF tạm trú */}
          <div className="p-3.5 bg-indigo-50/50 border border-indigo-200 rounded-2xl space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-indigo-600" />
                <span>Ảnh CCCD 2 Mặt (Bắt buộc để lưu hồ sơ &amp; xuất PDF tạm trú) *</span>
              </span>
            </div>

            {photoError && (
              <div role="alert" className="p-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{photoError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {cccdSides.map((side) => {
                const value = newTenant[side.field] || '';
                const busy = processingSide === side.key;
                return (
                  <div key={side.key} className="bg-white border border-slate-200 rounded-xl p-2.5 space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-bold text-slate-700">
                      <span>{side.label}</span>
                      {value && (
                        <button
                          type="button"
                          onClick={() => setNewTenant((prev) => ({ ...prev, [side.field]: '' }))}
                          className="inline-flex items-center gap-1 text-rose-600 hover:text-rose-800 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Xóa ảnh</span>
                        </button>
                      )}
                    </div>

                    <input
                      ref={side.ref}
                      type="file"
                      accept="image/*"
                      data-testid={side.testId}
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) handleCccdFile(side.key, file);
                      }}
                    />

                    {value ? (
                      <img
                        src={value}
                        alt={side.label}
                        className="w-full h-28 object-contain rounded-lg border border-slate-200 bg-slate-50"
                      />
                    ) : (
                      <div className="h-24 rounded-lg border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center text-[11px] text-slate-400">
                        Chưa tải ảnh {side.key === 'front' ? 'mặt trước' : 'mặt sau'}
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={Boolean(processingSide)}
                        onClick={() => side.ref.current?.click()}
                        className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                      >
                        <UploadCloud className="w-3.5 h-3.5" />
                        <span>{busy ? 'Đang xử lý…' : 'Tải ảnh'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(processingSide)}
                        onClick={() => {
                          setPhotoError('');
                          setCameraSide(side.key);
                        }}
                        className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        <span>Chụp ảnh</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Phân bổ Cơ sở & Phòng thuê còn trống */}
          <div className="p-4 bg-gradient-to-br from-purple-50/80 via-indigo-50/40 to-slate-50 border border-purple-200 rounded-2xl space-y-3 shadow-2xs">
            <div className="flex items-center justify-between border-b border-purple-100 pb-2">
              <span className="text-xs font-bold text-purple-900 flex items-center gap-1.5">
                <Building2 className="w-4 h-4 text-purple-600" />
                <span>Phân Bổ Phòng Cho Thuê</span>
              </span>
              <span className="text-[11px] font-semibold text-purple-700 bg-purple-100/70 px-2.5 py-0.5 rounded-full">
                Chỉ hiện phòng còn trống
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                  <span>Cơ sở thuê *</span>
                </label>
                <select
                  value={manualHouseCode}
                  onChange={(e) => setManualHouseCode(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-800 focus:outline-none focus:border-purple-500 shadow-2xs cursor-pointer"
                >
                  {(user?.role === 'STAFF' ? staffManageableHouses : facilities).map((f) => {
                    const countVacant = (rooms || []).filter(
                      (r) => (r.houseCode || facilities[0]?.code) === f.code && r.status === 'AVAILABLE' && (!r.occupants || r.occupants === 0)
                    ).length;
                    return (
                      <option key={f.code} value={f.code}>
                        {f.name} ({countVacant} phòng trống)
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Home className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                    <span>Phòng thuê còn trống *</span>
                  </span>
                  {manualVacantRooms.length > 0 && (
                    <span className="text-[10px] text-emerald-700 font-bold bg-emerald-50 border border-emerald-200/60 px-1.5 py-0.5 rounded">
                      {manualVacantRooms.length} phòng sẵn sàng
                    </span>
                  )}
                </label>
                {manualVacantRooms.length > 0 ? (
                  <select
                    value={newTenant.room}
                    onChange={(e) => handleManualRoomChange(e.target.value)}
                    className="w-full bg-white border border-purple-300 rounded-xl px-3 py-2.5 text-xs font-bold text-purple-800 focus:outline-none focus:ring-2 focus:ring-purple-400/20 shadow-2xs cursor-pointer"
                  >
                    {manualVacantRooms.map((r) => (
                      <option key={r.number} value={r.number}>
                        Phòng {r.number} - {r.floor} ({r.area}m² - {(r.price || 3500000).toLocaleString('vi-VN')} đ/tháng)
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="w-full px-3 py-2.5 bg-rose-50 border border-rose-200 rounded-xl text-xs font-bold text-rose-700 flex items-center gap-1.5">
                    <span>⚠️ Cơ sở này hiện đã kín phòng!</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Thời hạn hợp đồng</label>
              <select
                value={newTenant.contractDuration}
                onChange={(e) => {
                  const duration = Number(e.target.value);
                  const end = calculateContractEnd(newTenant.contractStart, duration);
                  setNewTenant({ ...newTenant, contractDuration: duration, contractEnd: end });
                }}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-purple-700 focus:outline-none focus:bg-white focus:border-purple-500 cursor-pointer"
              >
                <option value={3}>3 Tháng (Ngắn hạn)</option>
                <option value={6}>6 Tháng (Trung hạn)</option>
                <option value={12}>12 Tháng (1 năm - Tiêu chuẩn)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Ngày bắt đầu hợp đồng</label>
              <input
                type="text"
                value={newTenant.contractStart}
                onChange={(e) => {
                  const start = e.target.value;
                  const end = calculateContractEnd(start, newTenant.contractDuration);
                  setNewTenant({ ...newTenant, contractStart: start, contractEnd: end });
                }}
                placeholder="25/09/2026"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:bg-white focus:border-purple-500 font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Tiền cọc giữ chân (VNĐ)</label>
              <input
                type="number"
                value={newTenant.deposit}
                onChange={(e) => setNewTenant({ ...newTenant, deposit: Number(e.target.value) })}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:bg-white focus:border-purple-500 font-semibold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Hạn hợp đồng đến ngày (Tự động)</label>
              <div className="w-full bg-purple-50 border border-purple-200 rounded-xl px-3 py-2 text-xs text-purple-900 font-bold font-mono">
                {newTenant.contractEnd}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setShowModal(false)}
              className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors btn-press-ghost cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={Boolean(processingSide)}
              className="px-5 py-2.5 text-xs font-bold bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white rounded-xl shadow-md shadow-purple-600/25 transition-all btn-press cursor-pointer disabled:opacity-50"
            >
              Lưu Khách Thuê Mới
            </button>
          </div>
        </form>
      </Modal>

      <CameraCaptureModal
        isOpen={Boolean(cameraSide)}
        onClose={() => setCameraSide(null)}
        onCapture={(file) => handleCccdFile(cameraSide, file)}
        title={cameraSide === 'front' ? 'Chụp ảnh Mặt trước CCCD' : 'Chụp ảnh Mặt sau CCCD'}
        subtitle="Đặt thẻ CCCD ngay ngắn trong khung hình rồi nhấn Chụp ảnh."
        guideType="cccd"
        fileNamePrefix={cameraSide === 'front' ? 'manual_cccd_front' : 'manual_cccd_back'}
      />
    </>
  );
}
