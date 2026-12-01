import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { QrCode, Wallet } from 'lucide-react';
import { createDemoWallet } from '../../features/payments/api/demo-wallet';
import { generateSePayQrUrl } from '../../features/payments/api/sepay.api';
import { checkWalletTopUp, createWalletTopUp, getTenantWallet } from '../../features/payments/api/wallet.api';
import Modal from '../shared/Modal';

const vnd = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });
const buttonClass = 'rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-50';
const primaryButton = `${buttonClass} bg-indigo-600 text-white hover:bg-indigo-700`;
const secondaryButton = `${buttonClass} bg-slate-100 text-slate-700 hover:bg-slate-200`;

export default function TenantWallet({ testMode, tenantId }) {
  const demo = useMemo(() => testMode ? createDemoWallet(localStorage, tenantId) : null, [testMode, tenantId]);
  const [wallet, setWallet] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [view, setView] = useState(null);
  const [topUp, setTopUp] = useState(null);
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const inFlight = useRef(false);

  const loadWallet = useCallback(async signal => {
    setLoadError('');
    try {
      const result = demo ? demo.summary() : await getTenantWallet(signal);
      if (!signal?.aborted) setWallet(result);
    } catch (loadFailure) {
      if (!signal?.aborted) setLoadError(loadFailure.message);
    }
  }, [demo]);

  useEffect(() => {
    const controller = new AbortController();
    void loadWallet(controller.signal);
    return () => controller.abort();
  }, [loadWallet]);

  const run = async action => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    setFeedback('');
    try {
      await action();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  };

  const open = nextView => {
    setAmount('');
    setError('');
    setFeedback('');
    setView(nextView);
  };

  const showTopUp = entry => {
    setTopUp(entry);
    setView('DETAIL');
  };

  const create = event => {
    event.preventDefault();
    const value = Number(amount);
    if (!Number.isSafeInteger(value) || value < 1 || value > 999999999999) {
      setError('Vui lòng nhập số tiền nguyên dương bằng VND.');
      return;
    }
    void run(async () => {
      showTopUp(demo ? demo.create(value) : await createWalletTopUp(value));
      await loadWallet();
    });
  };

  const check = () => run(async () => {
    const result = demo ? demo.check(topUp.id) : await checkWalletTopUp(topUp.id);
    setTopUp(result);
    if (result.status === 'CONFIRMED') {
      setFeedback(demo ? 'Đã cập nhật số dư thử nghiệm.' : 'Đã xác nhận tiền nạp.');
      await loadWallet();
    } else {
      setFeedback('Chưa tìm thấy giao dịch khớp. Nếu đã chuyển khoản, hãy kiểm tra lại sau.');
    }
  });

  return (
    <section aria-labelledby="tenant-wallet-title" className="bento-card flex flex-wrap items-center justify-between gap-4 bg-white p-5">
      <div>
        <h2 id="tenant-wallet-title" className="flex items-center gap-2 text-sm font-bold text-slate-700">
          <Wallet className="h-4 w-4 text-indigo-600" /> Số dư tài khoản
        </h2>
        {wallet && <p className="mt-1 text-2xl font-black text-slate-900">{vnd.format(wallet.balance)}</p>}
        {demo && <p className="mt-1 text-xs text-slate-500">Số dư thử nghiệm, lưu trên trình duyệt này.</p>}
        {!wallet && !loadError && <p role="status" className="mt-1 text-xs text-slate-500">Đang tải số dư…</p>}
        {loadError && <p role="alert" className="mt-1 text-xs text-rose-700">{loadError}</p>}
        {wallet && !wallet.topUpAvailable && <p className="mt-1 text-xs text-slate-500">Nạp qua VietQR chưa được cấu hình.</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        {loadError && <button type="button" onClick={() => loadWallet()} className={secondaryButton}>Tải lại số dư</button>}
        {wallet && (
          <>
            <button type="button" onClick={() => open('HISTORY')} className={secondaryButton}>Lịch sử nạp</button>
            <button type="button" disabled={!wallet.topUpAvailable} onClick={() => open('CREATE')} className={`${primaryButton} flex items-center gap-2`}>
              <QrCode className="h-4 w-4" /> Nạp bằng VietQR
            </button>
          </>
        )}
      </div>

      <Modal isOpen={Boolean(view)} onClose={() => { if (!busy) setView(null); }} maxWidth="max-w-md">
        <section role="dialog" aria-modal="true" aria-labelledby="wallet-dialog-title" className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 id="wallet-dialog-title" className="font-bold text-slate-900">
              {view === 'HISTORY' ? 'Lịch sử nạp tiền' : 'Nạp tiền vào tài khoản'}
            </h3>
            <button type="button" disabled={busy} onClick={() => setView(null)} className={secondaryButton}>Đóng</button>
          </div>
          {view === 'CREATE' && (
            <form onSubmit={create} className="space-y-3">
              <label htmlFor="wallet-amount" className="block text-sm font-medium text-slate-700">Số tiền nạp (VND)</label>
              <input id="wallet-amount" type="number" inputMode="numeric" min="1" max="999999999999" step="1" required
                value={amount} onChange={event => setAmount(event.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2" />
              <button type="submit" disabled={busy} className={primaryButton}>
                {busy ? 'Đang tạo mã…' : demo ? 'Tạo giao dịch thử' : 'Tạo mã QR'}
              </button>
            </form>
          )}
          {view === 'HISTORY' && (
            <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto text-sm">
              {!wallet?.topUps.length && <li className="py-2 text-slate-500">Chưa có giao dịch nạp tiền.</li>}
              {wallet?.topUps.map(entry => (
                <li key={entry.id}>
                  <button type="button" onClick={() => showTopUp(entry)} className="flex w-full items-center justify-between gap-2 py-3 text-left">
                    <span>
                      <strong className="block">{vnd.format(entry.amount)}</strong>
                      <span className="text-xs text-slate-500">{new Date(entry.createdAt).toLocaleString('vi-VN')}</span>
                    </span>
                    <span className={entry.status === 'CONFIRMED' ? 'text-emerald-700' : 'text-amber-700'}>
                      {entry.status === 'CONFIRMED' ? 'Đã nạp' : 'Chờ xác nhận'}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {view === 'DETAIL' && topUp && (
            <div className="space-y-3 text-sm text-slate-700">
              {topUp.status === 'PENDING' && !demo && (
                <img className="mx-auto h-52 w-52 object-contain" alt="Mã VietQR nạp tiền"
                  src={generateSePayQrUrl({
                    accountNumber: topUp.accountNumber, bank: topUp.bank, amount: topUp.amount, content: topUp.reference,
                  })} />
              )}
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-xl bg-slate-50 p-3">
                <dt>Số tiền</dt><dd className="font-bold">{vnd.format(topUp.amount)}</dd>
                {!demo && <><dt>Ngân hàng</dt><dd>{topUp.bank}</dd><dt>Tài khoản nhận</dt><dd>{topUp.accountNumber}</dd></>}
                <dt>Nội dung</dt><dd className="break-all font-mono">{topUp.reference}</dd>
                <dt>Trạng thái</dt><dd>{topUp.status === 'CONFIRMED' ? 'Đã nạp' : 'Chờ xác nhận'}</dd>
              </dl>
              {topUp.status === 'PENDING' && (
                <>
                  <p className="text-xs text-slate-600">{demo
                    ? 'Mô phỏng bước thanh toán VietQR để thử cập nhật số dư.'
                    : 'Chuyển đúng số tiền và nội dung. Mỗi mã QR dùng cho một lần chuyển.'}</p>
                  <button type="button" disabled={busy} onClick={check} className={primaryButton}>
                    {busy ? 'Đang kiểm tra…' : demo ? 'Mô phỏng chuyển khoản' : 'Kiểm tra giao dịch'}
                  </button>
                </>
              )}
            </div>
          )}
          {feedback && <p role="status" className="text-sm text-slate-700">{feedback}</p>}
          {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
        </section>
      </Modal>
    </section>
  );
}
