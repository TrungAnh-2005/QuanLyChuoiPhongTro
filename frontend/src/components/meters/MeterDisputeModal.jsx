import { useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  CheckCircle2,
  Trash2,
  UploadCloud,
  X,
  Zap,
  Droplets,
  Send
} from 'lucide-react';
import Modal from '../shared/Modal';
import CameraCaptureModal from '../shared/CameraCaptureModal';
import { compressImageToDataUrl } from '../../shared/utils/image.js';

export default function MeterDisputeModal({
  isOpen,
  onClose,
  roomNumber,
  recordedPeriod,
  systemElec,
  systemWater,
  onSubmitDispute
}) {
  const fileInputRef = useRef(null);
  const [meterType, setMeterType] = useState('');
  const [actualReading, setActualReading] = useState('');
  const [note, setNote] = useState('');
  const [imagePreview, setImagePreview] = useState(null);
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const systemReading = meterType === 'ELECTRICITY' ? systemElec : systemWater;

  const handlePhotoFile = async (file) => {
    if (!file) return;
    setProcessingPhoto(true);
    setPhotoError('');
    try {
      const dataUrl = await compressImageToDataUrl(file, 1024, 0.8);
      setImagePreview(dataUrl);
    } catch (err) {
      setPhotoError(err?.message || 'Không thể xử lý ảnh. Vui lòng chọn ảnh khác.');
    } finally {
      setProcessingPhoto(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!meterType || actualReading === '' || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      await onSubmitDispute({
        meterType,
        systemReading,
        reportedReading: Number(actualReading),
        note,
        imageUrl: imagePreview
      });
      setSubmitted(true);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetAndClose = () => {
    if (submitting || cameraOpen) return;
    setSubmitted(false);
    setMeterType('');
    setError('');
    setActualReading('');
    setNote('');
    setImagePreview(null);
    setPhotoError('');
    setProcessingPhoto(false);
    setCameraOpen(false);
    onClose();
  };

  return (
    <>
      <Modal isOpen={isOpen} onClose={handleResetAndClose} maxWidth="max-w-md">
      <div>
        {/* Header */}
        <div className="flex items-center justify-between pb-3.5 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center font-bold">
              <AlertTriangle className="w-5 h-5 text-amber-600" />
            </div>
            <div>
              <h3 className="font-bold text-base text-slate-900">
                Phản Ánh Chỉ Số Sai Lệch (UC-T02)
              </h3>
              <p className="text-[11px] text-slate-500 font-mono">
                Phòng {roomNumber} · Kỳ {recordedPeriod}
              </p>
            </div>
          </div>
          <button
            onClick={handleResetAndClose}
            className="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {submitted ? (
          <div className="text-center py-6">
            <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto mb-3 animate-bounce">
              <CheckCircle2 className="w-7 h-7 stroke-[2.5]" />
            </div>
            <h4 className="text-base font-bold text-slate-900 mb-1">
              Đã Gửi Phản Ánh Tới Chủ Trọ!
            </h4>
            <p className="text-xs text-slate-500 mb-5 max-w-xs mx-auto">
              Theo dõi trạng thái và phản hồi của quản lý trong mục Bảo trì &amp; Sự cố.
            </p>
            <button
              onClick={handleResetAndClose}
              className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-all shadow-md btn-press cursor-pointer"
            >
              Đóng Cửa Sổ
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="pt-4 space-y-4 text-xs">
            {error && <p role="alert" className="text-rose-700">{error}</p>}
            {/* Choose type */}
            <div>
              <label className="block font-bold text-slate-700 mb-1.5">
                Loại khiếu nại *
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  aria-pressed={meterType === 'ELECTRICITY'}
                  onClick={() => setMeterType('ELECTRICITY')}
                  className={`p-3 rounded-xl border flex items-center justify-center gap-2 font-bold transition-all cursor-pointer ${
                    meterType === 'ELECTRICITY'
                      ? 'border-amber-500 bg-amber-50 text-amber-900 shadow-2xs'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Zap className="w-4 h-4 text-amber-500" />
                  <span>Công Tơ Điện</span>
                </button>

                <button
                  type="button"
                  aria-pressed={meterType === 'WATER'}
                  onClick={() => setMeterType('WATER')}
                  className={`p-3 rounded-xl border flex items-center justify-center gap-2 font-bold transition-all cursor-pointer ${
                    meterType === 'WATER'
                      ? 'border-blue-500 bg-blue-50 text-blue-900 shadow-2xs'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Droplets className="w-4 h-4 text-blue-500" />
                  <span>Đồng Hồ Nước</span>
                </button>
              </div>
            </div>

            {/* Current system reading vs Actual */}
            <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3 grid grid-cols-2 gap-3">
              <div>
                <span className="text-slate-400 block text-[11px]">Chỉ số hệ thống báo:</span>
                <span className="text-base font-black font-mono text-rose-600">
                  {meterType && systemReading != null ? `${systemReading} ${meterType === 'ELECTRICITY' ? 'kWh' : 'm³'}` : '—'}
                </span>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Chỉ số bạn nhìn thấy *:
                </label>
                <input
                  type="number"
                  required
                  min="0"
                  step="0.01"
                  placeholder="Gõ số thực tế"
                  value={actualReading}
                  onChange={(e) => setActualReading(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:border-purple-500"
                />
              </div>
            </div>

            {/* Upload or Capture Evidence Image */}
            <div className="space-y-2">
              <label className="block font-bold text-slate-700">
                Ảnh Chụp Mặt Đồng Hồ Làm Bằng Chứng (Tùy chọn)
              </label>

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
                  <span>Chụp ảnh trực tiếp</span>
                </button>
              </div>

              <p className="text-[10px] text-slate-400">
                Hỗ trợ chụp trực tiếp từ camera hoặc tải ảnh JPG, PNG, WebP (rõ nét số công tơ).
              </p>

              {photoError && (
                <div role="alert" className="p-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{photoError}</span>
                </div>
              )}

              {imagePreview && (
                <div className="relative rounded-xl border border-slate-200 bg-slate-50 p-2">
                  <img src={imagePreview} alt="Evidence" className="h-36 w-full object-contain rounded-lg bg-white" />
                  <button
                    type="button"
                    aria-label="Xóa ảnh"
                    onClick={() => {
                      setImagePreview(null);
                      setPhotoError('');
                    }}
                    className="absolute top-3 right-3 p-1 bg-black/60 text-white rounded-lg hover:bg-black/80 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={processingPhoto}
                      onClick={() => {
                        setPhotoError('');
                        setCameraOpen(true);
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 font-bold text-[11px] cursor-pointer disabled:opacity-50"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>Chụp lại</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setImagePreview(null);
                        setPhotoError('');
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-[11px] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Xóa ảnh</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Note */}
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Mô Tả Chi Tiết Hoặc Lý Do Phản Ánh
              </label>
              <textarea
                rows={2}
                placeholder="VD: Lúc 18h tối qua em kiểm tra đồng hồ chỉ mới chạy đến số..."
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-800 focus:outline-none focus:bg-white focus:border-purple-500"
              />
            </div>

            {/* Actions */}
            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={handleResetAndClose}
                className="px-4 py-2 text-slate-600 hover:bg-slate-100 font-bold rounded-xl transition-colors cursor-pointer"
              >
                Hủy Bỏ
              </button>
              <button
                type="submit"
                disabled={!meterType || submitting || processingPhoto}
                className="px-5 py-2.5 bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-700 hover:to-orange-700 text-white font-bold rounded-xl shadow-md shadow-amber-600/25 transition-all btn-press flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
                <span>{submitting ? 'Đang gửi…' : 'Gửi Khiếu Nại Đối Soát'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
      </Modal>

      <CameraCaptureModal
        isOpen={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={handlePhotoFile}
        title={
          meterType === 'ELECTRICITY'
            ? 'Chụp ảnh Công Tơ Điện (kWh)'
            : meterType === 'WATER'
            ? 'Chụp ảnh Đồng Hồ Nước (m³)'
            : 'Chụp ảnh Mặt Đồng Hồ Điện Nước'
        }
        subtitle="Canh dãy số trên mặt kính đồng hồ vào giữa khung và đảm bảo đủ sáng."
        guideType="meter"
        fileNamePrefix={
          meterType === 'ELECTRICITY'
            ? 'meter_dispute_elec'
            : meterType === 'WATER'
            ? 'meter_dispute_water'
            : 'meter_dispute'
        }
      />
    </>
  );
}
