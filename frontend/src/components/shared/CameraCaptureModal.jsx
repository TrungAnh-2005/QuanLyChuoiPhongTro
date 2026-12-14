import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Camera,
  Check,
  RefreshCw,
  RotateCcw,
  UploadCloud,
  X,
  AlertTriangle
} from 'lucide-react';

export default function CameraCaptureModal({
  isOpen,
  onClose,
  onCapture,
  title = 'Chụp ảnh trực tiếp',
  subtitle = 'Đưa tài liệu hoặc thiết bị vào khung hình rõ nét rồi nhấn Chụp ảnh.',
  guideType = 'cccd',
  fileNamePrefix = 'camera_capture'
}) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const fallbackInputRef = useRef(null);

  const [facingMode, setFacingMode] = useState('environment');
  const [isStarting, setIsStarting] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [capturedFile, setCapturedFile] = useState(null);
  const [capturedPreview, setCapturedPreview] = useState('');

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore track stop failures
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const clearPreview = useCallback(() => {
    setCapturedFile(null);
    setCapturedPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return '';
    });
  }, []);

  const startCamera = useCallback(async (mode) => {
    stopStream();
    setCameraError('');
    if (!navigator?.mediaDevices?.getUserMedia) {
      setCameraError('Trình duyệt hiện tại không hỗ trợ truy cập camera trực tiếp. Bạn vẫn có thể chọn/chụp ảnh bằng nút tải ảnh bên dưới.');
      return;
    }
    setIsStarting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: mode },
          width: { ideal: 1280 },
          height: { ideal: 720 }
        },
        audio: false
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
    } catch (err) {
      const msg = err?.name === 'NotAllowedError'
        ? 'Trình duyệt đã từ chối quyền truy cập camera. Vui lòng cấp quyền camera hoặc dùng nút chụp/tải ảnh thay thế.'
        : err?.name === 'NotFoundError'
        ? 'Không tìm thấy webcam/camera khả dụng trên thiết bị này.'
        : 'Không thể khởi động camera. Vui lòng kiểm tra thiết bị hoặc dùng nút chụp/tải ảnh thay thế.';
      setCameraError(msg);
    } finally {
      setIsStarting(false);
    }
  }, [stopStream]);

  useEffect(() => {
    if (!isOpen) {
      stopStream();
      clearPreview();
      setCameraError('');
      return undefined;
    }

    if (!capturedPreview) {
      startCamera(facingMode);
    }

    return () => {
      stopStream();
    };
  }, [isOpen, facingMode, capturedPreview, startCamera, stopStream, clearPreview]);

  const handleClose = () => {
    stopStream();
    clearPreview();
    onClose?.();
  };

  const handleSnap = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `${fileNamePrefix}_${Date.now()}.jpg`, {
          type: 'image/jpeg'
        });
        stopStream();
        setCapturedFile(file);
        setCapturedPreview((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return URL.createObjectURL(file);
        });
      },
      'image/jpeg',
      0.92
    );
  };

  const handleRetake = () => {
    clearPreview();
  };

  const handleConfirm = () => {
    if (!capturedFile) return;
    const fileToSend = capturedFile;
    stopStream();
    clearPreview();
    onCapture?.(fileToSend);
    onClose?.();
  };

  const handleFallbackFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopStream();
    clearPreview();
    onCapture?.(file);
    onClose?.();
  };

  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-[10000] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-indigo-600 to-purple-600 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-white/15 shrink-0">
              <Camera className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-extrabold truncate">{title}</h3>
              <p className="text-[11px] text-indigo-100 truncate">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Đóng camera"
            className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Viewport */}
        <div className="p-4 sm:p-5 bg-slate-950 relative flex items-center justify-center min-h-[280px] sm:min-h-[340px]">
          {capturedPreview ? (
            <img
              src={capturedPreview}
              alt="Ảnh vừa chụp"
              className="max-h-[52vh] w-full object-contain rounded-2xl border border-slate-700"
            />
          ) : cameraError ? (
            <div className="bg-slate-900 border border-rose-500/40 rounded-2xl p-5 text-center max-w-md space-y-3">
              <div className="w-11 h-11 rounded-2xl bg-rose-500/20 text-rose-400 flex items-center justify-center mx-auto">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <p className="text-xs text-slate-200 leading-relaxed">{cameraError}</p>
              <button
                type="button"
                onClick={() => fallbackInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
              >
                <UploadCloud className="w-4 h-4" />
                <span>Mở camera hệ thống / Chọn ảnh</span>
              </button>
              <input
                ref={fallbackInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleFallbackFile}
                className="hidden"
              />
            </div>
          ) : (
            <div className="relative w-full flex items-center justify-center overflow-hidden rounded-2xl">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full max-h-[52vh] object-cover rounded-2xl bg-black"
              />
              {/* Framing Guide Overlay */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
                {guideType === 'cccd' ? (
                  <div className="w-full max-w-sm aspect-[16/10] border-2 border-dashed border-emerald-400/90 rounded-2xl shadow-[0_0_0_9999px_rgba(2,6,23,0.42)] flex items-end justify-center pb-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-black/65 text-emerald-300 text-[10px] font-bold">
                      Đặt thẻ CCCD vừa khít trong khung
                    </span>
                  </div>
                ) : guideType === 'photo' ? (
                  <div className="w-full max-w-md aspect-[4/3] border-2 border-dashed border-indigo-300/90 rounded-2xl shadow-[0_0_0_9999px_rgba(2,6,23,0.32)] flex items-end justify-center pb-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-black/65 text-indigo-200 text-[10px] font-bold">
                      Đưa sự cố / thiết bị vào khung hình
                    </span>
                  </div>
                ) : (
                  <div className="w-64 h-44 border-2 border-dashed border-amber-400/90 rounded-2xl shadow-[0_0_0_9999px_rgba(2,6,23,0.42)] flex items-end justify-center pb-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-black/65 text-amber-300 text-[10px] font-bold">
                      Canh dãy số đồng hồ vào giữa khung
                    </span>
                  </div>
                )}
              </div>
              {isStarting && (
                <div className="absolute inset-0 bg-slate-950/70 flex items-center justify-center text-white text-xs font-bold">
                  Đang khởi động camera...
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Controls */}
        <div className="px-5 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
          {capturedPreview ? (
            <>
              <button
                type="button"
                onClick={handleRetake}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Chụp lại</span>
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>Dùng ảnh này</span>
              </button>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))}
                  disabled={Boolean(cameraError)}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-50 text-slate-700 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Đổi camera ({facingMode === 'environment' ? 'Sau' : 'Trước'})</span>
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={handleSnap}
                  disabled={isStarting || Boolean(cameraError)}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 disabled:opacity-50 text-white font-bold text-xs shadow-md flex items-center gap-1.5 cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  <span>Chụp ảnh</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
