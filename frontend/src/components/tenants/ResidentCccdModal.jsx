import { useState } from 'react';
import { ImageOff, MapPin, Phone, Printer, ShieldCheck, X, ZoomIn } from 'lucide-react';
import Modal from '../shared/Modal.jsx';
import { printResidencePdf } from '../../features/tenants/residence-export.js';

export const isValidCccdPhotoUrl = (url) =>
  typeof url === 'string' && (url.startsWith('data:image') || url.startsWith('http') || url.startsWith('/'));

function PhotoCard({ title, url, emptyText, heightClass = 'h-56', onZoom }) {
  const valid = isValidCccdPhotoUrl(url);
  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-slate-700">{title}</span>
        {valid && (
          <button
            type="button"
            onClick={() => onZoom({ title, url })}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:text-indigo-800 cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
            <span>Phóng to</span>
          </button>
        )}
      </div>
      {valid ? (
        <button
          type="button"
          onClick={() => onZoom({ title, url })}
          className="w-full block rounded-xl overflow-hidden border border-slate-200 bg-slate-950/5 cursor-zoom-in"
          title={`Phóng to ${title}`}
        >
          <img
            src={url}
            alt={title}
            className={`w-full ${heightClass} object-contain bg-slate-950/5`}
          />
        </button>
      ) : (
        <div className={`${heightClass} rounded-xl border border-dashed border-slate-300 bg-white flex flex-col items-center justify-center gap-2 text-slate-400 px-4 text-center`}>
          <ImageOff className="w-6 h-6" />
          <span className="text-xs font-medium">{emptyText}</span>
        </div>
      )}
    </div>
  );
}

/**
 * Reusable 2-sided CCCD image gallery with click-to-zoom lightbox modal.
 */
export function CccdPhotoGallery({ frontUrl, backUrl, heightClass = 'h-56', compactEmpty = false }) {
  const [zoomedPhoto, setZoomedPhoto] = useState(null);
  const hasAny = isValidCccdPhotoUrl(frontUrl) || isValidCccdPhotoUrl(backUrl);

  if (!hasAny && compactEmpty) {
    return <p className="text-slate-400 italic text-xs">Khách thuê chưa tải lên ảnh CCCD.</p>;
  }

  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <PhotoCard
          title="Mặt trước CCCD"
          url={frontUrl}
          emptyText="Chưa có ảnh mặt trước CCCD"
          heightClass={heightClass}
          onZoom={setZoomedPhoto}
        />
        <PhotoCard
          title="Mặt sau CCCD"
          url={backUrl}
          emptyText="Chưa có ảnh mặt sau CCCD"
          heightClass={heightClass}
          onZoom={setZoomedPhoto}
        />
      </div>

      <Modal isOpen={Boolean(zoomedPhoto)} onClose={() => setZoomedPhoto(null)} maxWidth="max-w-3xl">
        {zoomedPhoto && (
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h4 className="font-bold text-slate-900 text-sm">{zoomedPhoto.title}</h4>
              <button
                type="button"
                aria-label="Đóng ảnh phóng to"
                onClick={() => setZoomedPhoto(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="rounded-2xl overflow-hidden border border-slate-200 bg-slate-950/5 flex items-center justify-center max-h-[75vh]">
              <img
                src={zoomedPhoto.url}
                alt={zoomedPhoto.title}
                className="max-h-[75vh] w-auto object-contain"
              />
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}

/**
 * Modal displaying front and back CCCD images uploaded by a resident/tenant.
 */
export default function ResidentCccdModal({ resident, onClose }) {
  return (
    <Modal isOpen={Boolean(resident)} onClose={() => onClose?.()} maxWidth="max-w-2xl">
      {resident && (
        <div className="space-y-4 text-xs">
          <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-extrabold text-slate-900">{resident.fullName}</h3>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                  resident.roleInRoom === 'REPRESENTATIVE'
                    ? 'bg-purple-50 text-purple-700 border-purple-200'
                    : 'bg-sky-50 text-sky-700 border-sky-200'
                }`}>
                  {resident.roleInRoom === 'REPRESENTATIVE' ? 'Chủ Hợp Đồng' : 'Ở Ghép Cùng Phòng'}
                </span>
              </div>
              <p className="text-slate-500 mt-0.5 font-medium">
                Phòng {resident.roomNumber || '—'} · {resident.house || resident.houseCode || 'Chưa rõ cơ sở'}
              </p>
            </div>
            <button
              type="button"
              aria-label="Đóng"
              onClick={() => onClose?.()}
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 p-3.5 rounded-2xl border border-slate-200/70">
            <div>
              <span className="text-[11px] text-slate-500">Số CCCD</span>
              <div className="font-mono font-bold text-slate-900 mt-0.5 flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>{resident.cccd || 'Chưa cập nhật'}</span>
              </div>
            </div>
            <div>
              <span className="text-[11px] text-slate-500">Số điện thoại</span>
              <div className="font-mono font-bold text-purple-700 mt-0.5 flex items-center gap-1">
                <Phone className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                <span>{resident.phone || 'Chưa cập nhật'}</span>
              </div>
            </div>
            <div>
              <span className="text-[11px] text-slate-500">Thường trú / Quê quán</span>
              <div className="font-semibold text-slate-800 mt-0.5 flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                <span>{resident.permanentAddress || resident.hometown || resident.address || 'Chưa cập nhật'}</span>
              </div>
            </div>
          </div>

          <CccdPhotoGallery
            key={resident.id || resident.cccd}
            frontUrl={resident.cccdFrontUrl}
            backUrl={resident.cccdBackUrl}
            heightClass="h-56"
          />

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => printResidencePdf({ residents: [resident], facilityLabel: resident.house || resident.houseCode || 'Cơ sở nhà trọ' })}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold cursor-pointer inline-flex items-center gap-1.5"
            >
              <Printer className="w-4 h-4" />
              <span>Xuất PDF Tạm Trú (CT01)</span>
            </button>
            <button
              type="button"
              onClick={() => onClose?.()}
              className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold cursor-pointer"
            >
              Đóng
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
