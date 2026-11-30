import { useRef, useState } from 'react';
import { Download, FileText, X } from 'lucide-react';
import Modal from '../shared/Modal';

const money = amount => amount == null ? 'Chưa cập nhật' : `${Number(amount).toLocaleString('vi-VN')} đ`;

export default function ResidentContractModal({ isOpen, onClose, contract, onSignSuccess }) {
  const [agreedTerms, setAgreedTerms] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  const summary = useRef(null);

  if (!contract) return null;

  const handleConfirmSign = async event => {
    event.preventDefault();
    if (!onSignSuccess || !agreedTerms || inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    setError('');
    try {
      const result = await onSignSuccess(contract.id);
      if (result?.success === false) throw new Error(result.error || result.message || 'Không thể lưu xác nhận.');
    } catch (signError) {
      setError(signError.message || 'Không thể lưu xác nhận. Vui lòng thử lại.');
    } finally {
      setSubmitting(false);
      inFlight.current = false;
    }
  };

  const printContract = () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      setError('Vui lòng cho phép mở cửa sổ để in hoặc lưu PDF.');
      return;
    }

    printWindow.opener = null;
    printWindow.document.title = `Hợp đồng ${contract.contractCode || ''}`;
    const content = printWindow.document.createElement('pre');
    content.style.cssText = 'font: 14px/1.6 system-ui; white-space: pre-wrap; margin: 24px';
    content.textContent = summary.current.innerText;
    printWindow.document.body.append(content);
    printWindow.print();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} maxWidth="max-w-2xl">
      <section aria-labelledby="resident-contract-title" className="space-y-4 text-sm">
        <header className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <h3 id="resident-contract-title" className="flex items-center gap-2 font-bold text-slate-900">
            <FileText className="h-5 w-5 text-purple-600" />
            Hợp đồng thuê phòng điện tử
          </h3>
          <button type="button" onClick={onClose} aria-label="Đóng hợp đồng" className="p-2 text-slate-500">
            <X className="h-5 w-5" />
          </button>
        </header>

        <div ref={summary} className="space-y-3">
          <dl className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4">
            <div><dt className="text-slate-500">Mã hợp đồng</dt><dd className="font-semibold">{contract.contractCode}</dd></div>
            <div><dt className="text-slate-500">Phòng</dt><dd className="font-semibold">{contract.roomNumber || 'Chưa cập nhật'}</dd></div>
            <div><dt className="text-slate-500">Khách thuê</dt><dd className="font-semibold">{contract.tenantName || 'Chưa cập nhật'}</dd></div>
            <div><dt className="text-slate-500">Thời hạn</dt><dd className="font-semibold">{contract.startDate} – {contract.endDate}</dd></div>
            <div><dt className="text-slate-500">Tiền thuê</dt><dd className="font-semibold">{money(contract.rentalPrice)} / tháng</dd></div>
            <div><dt className="text-slate-500">Tiền cọc</dt><dd className="font-semibold">{money(contract.depositAmount)}</dd></div>
          </dl>
          <p className="font-semibold text-slate-700">
            {contract.signedElectronically ? 'Đã ký xác nhận điện tử' : 'Chưa ký xác nhận điện tử'}
            {contract.signedAt && ` · ${new Date(contract.signedAt).toLocaleString('vi-VN')}`}
          </p>
          <div>
            <h4 className="font-bold text-slate-800">Điều khoản hợp đồng</h4>
            <p className="mt-1 whitespace-pre-wrap text-slate-700">{contract.terms?.trim() || 'Chưa cập nhật điều khoản trong hệ thống.'}</p>
          </div>
        </div>

        {onSignSuccess && (
          <form onSubmit={handleConfirmSign} className="space-y-3 border-t border-slate-100 pt-4">
            <label className="flex items-start gap-2 text-slate-800">
              <input type="checkbox" checked={agreedTerms} onChange={event => setAgreedTerms(event.target.checked)} />
              Tôi xác nhận thông tin hợp đồng thuê phòng ở trên.
            </label>
            <button type="submit" disabled={!agreedTerms || submitting} className="rounded-xl bg-purple-600 px-4 py-2 font-bold text-white disabled:opacity-50">
              {submitting ? 'Đang gửi xác nhận…' : 'Ký xác nhận điện tử'}
            </button>
          </form>
        )}

        {error && <p role="alert" className="text-rose-700">{error}</p>}
        <button type="button" onClick={printContract} className="flex items-center gap-2 rounded-xl bg-purple-50 px-4 py-2 font-bold text-purple-700">
          <Download className="h-4 w-4" />
          In hoặc lưu PDF
        </button>
      </section>
    </Modal>
  );
}
