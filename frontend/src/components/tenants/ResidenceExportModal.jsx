import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, FileSpreadsheet, FileText, Printer, X } from 'lucide-react';
import Modal from '../shared/Modal.jsx';
import { isValidCccdPhotoUrl } from './ResidentCccdModal.jsx';
import { downloadResidenceCsv, printResidencePdf } from '../../features/tenants/residence-export.js';

const keyOf = (r, idx) => String(r?.id ?? r?.cccd ?? idx);

/**
 * Modal allowing staff/landlords to select residents, preview 2-sided CCCD photos, and export CT01 PDF or CSV.
 */
export default function ResidenceExportModal({ isOpen, onClose, residents = [], facilityLabel = 'Tất cả cơ sở' }) {
  const [selectedKeys, setSelectedKeys] = useState([]);
  const [exporting, setExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState('');

  useEffect(() => {
    if (isOpen) {
      setSelectedKeys(residents.map((r, i) => keyOf(r, i)));
      setExportNotice('');
    }
  }, [isOpen, residents]);

  const selectedResidents = useMemo(
    () => residents.filter((r, i) => selectedKeys.includes(keyOf(r, i))),
    [residents, selectedKeys]
  );

  const toggleKey = (key) => {
    setSelectedKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleExportPdf = async () => {
    if (selectedResidents.length === 0 || exporting) return;
    setExporting(true);
    setExportNotice('');
    try {
      await printResidencePdf({ residents: selectedResidents, facilityLabel });
      setExportNotice('Đã mở hộp thoại in / lưu file PDF Mẫu CT01 kèm ảnh CCCD 2 mặt.');
    } catch (err) {
      setExportNotice(err?.message || 'Không thể xuất file PDF.');
    } finally {
      setExporting(false);
    }
  };

  const handleExportCsv = () => {
    if (selectedResidents.length === 0) return;
    downloadResidenceCsv(selectedResidents);
    setExportNotice('Đã tải xuống bảng kê Excel/CSV danh sách nhân khẩu.');
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} maxWidth="max-w-3xl">
      <div className="space-y-4 text-xs">
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <FileText className="w-5 h-5 text-emerald-600" />
              <span>Xuất Hồ Sơ Tạm Trú / Tạm Vắng (Mẫu CT01 kèm CCCD)</span>
            </h3>
            <p className="text-slate-500 mt-0.5">
              Cơ sở: <strong>{facilityLabel}</strong> · Chọn cư dân cần xuất file PDF hoặc Excel nộp Cảnh sát khu vực / VNeID.
            </p>
          </div>
          <button
            type="button"
            aria-label="Đóng"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200/80">
          <span className="font-bold text-slate-700">
            Đã chọn {selectedResidents.length}/{residents.length} cư dân
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedKeys(residents.map((r, i) => keyOf(r, i)))}
              className="text-indigo-700 font-bold hover:underline cursor-pointer"
            >
              Chọn tất cả
            </button>
            <span className="text-slate-300">|</span>
            <button
              type="button"
              onClick={() => setSelectedKeys([])}
              className="text-slate-500 font-bold hover:underline cursor-pointer"
            >
              Bỏ chọn
            </button>
          </div>
        </div>

        <div className="max-h-72 overflow-y-auto space-y-2.5 pr-1">
          {residents.length === 0 ? (
            <p className="text-center py-6 text-slate-400">Không có cư dân nào phù hợp bộ lọc hiện tại.</p>
          ) : (
            residents.map((r, idx) => {
              const k = keyOf(r, idx);
              const checked = selectedKeys.includes(k);
              const hasFront = isValidCccdPhotoUrl(r.cccdFrontUrl);
              const hasBack = isValidCccdPhotoUrl(r.cccdBackUrl);
              const hasBoth = hasFront && hasBack;
              return (
                <label
                  key={k}
                  className={`block p-3 rounded-2xl border transition cursor-pointer ${
                    checked ? 'border-emerald-300 bg-emerald-50/40' : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleKey(k)}
                        className="rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                      />
                      <div>
                        <div className="font-bold text-slate-900 text-xs">
                          {r.fullName} · <span className="font-mono text-indigo-700">Phòng {r.roomNumber}</span>
                        </div>
                        <div className="text-[11px] text-slate-500">
                          CCCD: <span className="font-mono font-semibold text-slate-700">{r.cccd || 'Chưa cập nhật'}</span> · {r.permanentAddress || r.hometown || 'Hà Nội'}
                        </div>
                      </div>
                    </div>

                    {hasBoth ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-bold">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Đủ 2 mặt CCCD</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold">
                        <AlertCircle className="w-3 h-3" />
                        <span>Thiếu ảnh CCCD</span>
                      </span>
                    )}
                  </div>

                  {(hasFront || hasBack) && (
                    <div className="mt-2.5 pl-6 grid grid-cols-2 gap-2">
                      {hasFront ? (
                        <img src={r.cccdFrontUrl} alt={`CCCD mặt trước - ${r.fullName}`} className="h-20 w-full object-contain rounded-lg border border-slate-200 bg-white" />
                      ) : (
                        <div className="h-20 rounded-lg border border-dashed border-slate-300 bg-white flex items-center justify-center text-[10px] text-slate-400">Chưa có mặt trước</div>
                      )}
                      {hasBack ? (
                        <img src={r.cccdBackUrl} alt={`CCCD mặt sau - ${r.fullName}`} className="h-20 w-full object-contain rounded-lg border border-slate-200 bg-white" />
                      ) : (
                        <div className="h-20 rounded-lg border border-dashed border-slate-300 bg-white flex items-center justify-center text-[10px] text-slate-400">Chưa có mặt sau</div>
                      )}
                    </div>
                  )}
                </label>
              );
            })
          )}
        </div>

        {exportNotice && (
          <div role="status" className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">
            {exportNotice}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
          >
            Đóng
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={selectedResidents.length === 0}
              onClick={handleExportCsv}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 font-bold cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
              <span>Xuất Excel / CSV</span>
            </button>
            <button
              type="button"
              disabled={selectedResidents.length === 0 || exporting}
              onClick={handleExportPdf}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-bold shadow-sm cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
            >
              <Printer className="w-4 h-4" />
              <span>{exporting ? 'Đang tạo PDF…' : 'Xuất PDF Tạm Trú (Mẫu CT01 kèm CCCD)'}</span>
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
