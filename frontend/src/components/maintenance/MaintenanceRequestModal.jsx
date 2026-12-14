import { useRef, useState } from 'react';
import { AlertCircle, Camera, Trash2, UploadCloud, Wrench } from 'lucide-react';
import Modal from '../shared/Modal';
import CameraCaptureModal from '../shared/CameraCaptureModal';
import { compressImageToDataUrl } from '../../shared/utils/image.js';

export default function MaintenanceRequestModal({ isOpen, onClose, onSubmit, newTicket, setNewTicket, categories, rentedRooms }) {
  const isTenant = rentedRooms !== undefined;
  const fileInputRef = useRef(null);
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [cameraOpen, setCameraOpen] = useState(false);

  const updateField = (field, value) => setNewTicket(ticket => ({ ...ticket, [field]: value }));

  const handlePhotoFile = async (file) => {
    if (!file) return;
    setProcessingPhoto(true);
    setPhotoError('');
    try {
      const dataUrl = await compressImageToDataUrl(file, 1024, 0.8);
      updateField('imageUrl', dataUrl);
    } catch (err) {
      setPhotoError(err?.message || 'Không thể xử lý ảnh. Vui lòng chọn ảnh khác.');
    } finally {
      setProcessingPhoto(false);
    }
  };

  return (
    <>
      <Modal isOpen={isOpen} onClose={onClose} maxWidth="max-w-md">
        <h2 className="text-base font-bold text-slate-900 mb-3 flex items-center gap-2">
          <Wrench className="w-5 h-5 text-purple-600" />
          <span>{isTenant ? 'Gửi Báo Hỏng Thiết Bị (Kèm Ảnh)' : 'Tạo Phiếu Sửa Chữa Mới'}</span>
        </h2>
        <form onSubmit={onSubmit} className="space-y-3.5 text-xs">
          <div>
            <label className="block font-bold text-slate-700 mb-1">
              {isTenant ? 'Vị trí / Phòng gặp sự cố *' : 'Số phòng hoặc khu vực sự cố *'}
            </label>
            {isTenant ? (
              <select
                value={newTicket.room}
                onChange={(e) => updateField('room', e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:outline-none focus:bg-white focus:border-purple-500 cursor-pointer"
              >
                {rentedRooms.map((rm) => (
                  <option key={rm} value={rm}>
                    Phòng {rm} (Phòng bạn đang thuê)
                  </option>
                ))}
                <option value="Khu vực chung">
                  Khu vực sinh hoạt chung (Nhà xe, Sân phơi, Cổng chính)
                </option>
              </select>
            ) : (
              <input
                type="text"
                required
                placeholder="Ví dụ: P.101 hoặc Khu vực chung"
                value={newTicket.room}
                onChange={(e) => updateField('room', e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-bold"
              />
            )}
          </div>

          <div>
            <label htmlFor="maintenance-category" className="block font-bold text-slate-700 mb-1">Loại khiếu nại / sự cố *</label>
            <select
              id="maintenance-category"
              required
              value={newTicket.category}
              onChange={(e) => updateField('category', e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-bold"
            >
              <option value="" disabled>Chọn loại khiếu nại</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Mô tả chi tiết hỏng hóc *</label>
            <textarea
              rows={3}
              required
              placeholder="Ví dụ: Vòi xịt bồn cầu bị rỉ nước liên tục, chảy tràn ra sàn..."
              value={newTicket.issue}
              onChange={(e) => updateField('issue', e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 focus:outline-none focus:bg-white focus:border-purple-500"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Mức độ ưu tiên</label>
            <select
              value={newTicket.priority}
              onChange={(e) => updateField('priority', e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-semibold"
            >
              <option value="LOW">Thấp (Đèn mờ, rèm lỏng...)</option>
              <option value="MEDIUM">Bình thường (Cửa kẹt, quạt kêu...)</option>
              <option value="HIGH">Khẩn cấp (Chập điện, vỡ ống nước, hỏng khóa chính...)</option>
            </select>
          </div>

          <div className="space-y-2">
            <label className="block font-bold text-slate-700">Hình ảnh bằng chứng hiện trường</label>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) handlePhotoFile(file);
              }}
            />

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={processingPhoto}
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 font-bold cursor-pointer disabled:opacity-50"
              >
                <UploadCloud className="w-4 h-4" />
                <span>{processingPhoto ? 'Đang xử lý ảnh…' : 'Tải ảnh lên'}</span>
              </button>
              <button
                type="button"
                disabled={processingPhoto}
                onClick={() => {
                  setPhotoError('');
                  setCameraOpen(true);
                }}
                className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 font-bold cursor-pointer disabled:opacity-50"
              >
                <Camera className="w-4 h-4" />
                <span>Chụp ảnh</span>
              </button>
            </div>

            {photoError && (
              <div role="alert" className="p-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{photoError}</span>
              </div>
            )}

            {newTicket.imageUrl && (
              <div className="relative rounded-xl border border-slate-200 bg-slate-50 p-2">
                <img
                  src={newTicket.imageUrl}
                  alt="Ảnh sự cố đính kèm"
                  className="h-36 w-full object-contain rounded-lg bg-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    updateField('imageUrl', '');
                    setPhotoError('');
                  }}
                  className="mt-2 w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-[11px] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Xóa ảnh</span>
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={processingPhoto}
              className="px-5 py-2.5 font-bold bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white rounded-xl shadow-md btn-press cursor-pointer disabled:opacity-50"
            >
              {isTenant ? 'Gửi Yêu Cầu Sửa Chữa' : 'Tạo Phiếu Sửa Chữa'}
            </button>
          </div>
        </form>
      </Modal>

      <CameraCaptureModal
        isOpen={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={handlePhotoFile}
        title="Chụp ảnh sự cố hiện trường"
        subtitle="Chụp rõ vị trí hư hỏng hoặc thiết bị gặp sự cố."
        guideType="photo"
        fileNamePrefix="maintenance_issue"
      />
    </>
  );
}
