import { useEffect, useState } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import { CheckCircle2, XCircle, Loader2, ArrowLeft } from 'lucide-react';
import api from '../../../shared/api/client';
import { useData } from '../../../shared/data/RentalDataContext';
import { useAuth } from '../../auth/AuthContext';

const inflightMoMoVerifyRequests = new Map();

function verifyMoMoOnce(searchKey, queryParams) {
  if (!inflightMoMoVerifyRequests.has(searchKey)) {
    const promise = api.get('/payments/momo/verify', { params: queryParams, timeout: 60000 })
      .finally(() => {
        setTimeout(() => inflightMoMoVerifyRequests.delete(searchKey), 5000);
      });
    inflightMoMoVerifyRequests.set(searchKey, promise);
  }
  return inflightMoMoVerifyRequests.get(searchKey);
}

export default function MoMoReturnPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [result, setResult] = useState(null);
  const [pendingInfo] = useState(() => {
    try {
      const raw = localStorage.getItem('rental_pending_payment');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const { refreshData } = useData();
  const { user } = useAuth();

  useEffect(() => {
    let active = true;
    const queryParams = Object.fromEntries(params);
    verifyMoMoOnce(params.toString(), queryParams)
      .then(async (response) => {
        if (active) setResult(response);
        try { localStorage.removeItem('rental_pending_payment'); } catch {}
        await refreshData();
      })
      .catch((error) => {
        if (active) setResult({ success: false, message: error.message });
        try { localStorage.removeItem('rental_pending_payment'); } catch {}
      });
    return () => { active = false; };
  }, [params]);

  const isDeposit = pendingInfo?.type === 'DEPOSIT' || result?.invoiceType === 'DEPOSIT';
  const isWallet = pendingInfo?.type === 'WALLET' || result?.invoiceType === 'WALLET';
  const backPath = isDeposit
    ? '/'
    : isWallet
      ? '/invoices'
      : (pendingInfo?.type === 'SAAS' || result?.invoiceType === 'SAAS')
        ? '/invoices/saas'
        : user?.role === 'STAFF'
          ? '/invoices/tenant'
          : '/invoices';

  useEffect(() => {
    if (!result?.success || !isDeposit) return;
    const timer = setTimeout(() => navigate('/'), 1500);
    return () => clearTimeout(timer);
  }, [result?.success, isDeposit, navigate]);

  return (
    <main className="max-w-xl mx-auto p-6 sm:p-8">
      <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-sm space-y-5">
        <div className="flex items-center gap-3">
          {!result ? (
            <Loader2 className="w-7 h-7 text-pink-600 animate-spin shrink-0" />
          ) : result.success ? (
            <CheckCircle2 className="w-7 h-7 text-emerald-600 shrink-0" />
          ) : (
            <XCircle className="w-7 h-7 text-rose-600 shrink-0" />
          )}
          <h1 className="text-xl font-bold text-slate-900">Kết quả thanh toán MoMo</h1>
        </div>

        <p
          role="status"
          className={`p-4 rounded-2xl border text-sm font-medium ${
            !result
              ? 'bg-slate-50 border-slate-200 text-slate-700'
              : result.success
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {result
            ? (result.success && isDeposit
                ? 'Thanh toán tiền cọc qua MoMo thành công! Đang chuyển về màn hình Trọ của bạn…'
                : result.success && isWallet
                  ? 'Nạp tiền vào tài khoản qua MoMo thành công! Số dư ví đã được cập nhật.'
                  : result.message)
            : 'Đang xác minh giao dịch với máy chủ…'}
        </p>

        <Link
          to={backPath}
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl transition"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{isDeposit ? 'Chuyển đến Trọ của bạn' : isWallet ? 'Quay lại ví & hóa đơn' : 'Quay lại hóa đơn'}</span>
        </Link>
      </div>
    </main>
  );
}
