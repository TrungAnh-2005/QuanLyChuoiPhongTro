import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, CreditCard, ExternalLink, Loader2, QrCode, Smartphone, Wallet } from 'lucide-react';
import { createDemoWallet } from '../../features/payments/api/demo-wallet';
import { createMoMoPaymentUrl, MOMO_TEST_ACCOUNT } from '../../features/payments/api/momo.api';
import { generateSePayQrUrl } from '../../features/payments/api/sepay.api';
import { createVNPayPaymentUrl, VNPAY_TEST_CARD } from '../../features/payments/api/vnpay.api';
import { checkWalletTopUp, createWalletTopUp, getTenantWallet } from '../../features/payments/api/wallet.api';
import Modal from '../shared/Modal';

const vnd = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });
const AUTO_CHECK_INTERVAL_MS = 5000;
const PRESET_AMOUNTS = [100000, 500000, 1000000, 2000000];
const GATEWAYS = [
  { id: 'SEPAY', label: 'SePay', subtitle: 'VietQR tự động', icon: QrCode },
  { id: 'VNPAY', label: 'VNPay', subtitle: 'ATM / QR Sandbox', icon: CreditCard },
  { id: 'MOMO', label: 'MoMo', subtitle: 'Ví điện tử MoMo', icon: Smartphone },
];
const METHOD_LABELS = { SEPAY: 'SePay (VietQR)', VNPAY: 'VNPay', MOMO: 'MoMo', REFUND: 'Hoàn tiền chỉ số' };

const buttonClass = 'rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-50 cursor-pointer';
const primaryButton = `${buttonClass} bg-indigo-600 text-white hover:bg-indigo-700`;
const secondaryButton = `${buttonClass} bg-slate-100 text-slate-700 hover:bg-slate-200`;

const resolveMethod = entry => entry?.method || (['VNPAY', 'MOMO', 'REFUND'].includes(entry?.bank) ? entry.bank : 'SEPAY');

export default function TenantWallet({ testMode, tenantId }) {
  const demo = useMemo(() => testMode ? createDemoWallet(localStorage, tenantId) : null, [testMode, tenantId]);
  const [wallet, setWallet] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [view, setView] = useState(null);
  const [topUp, setTopUp] = useState(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('SEPAY');
  const [busy, setBusy] = useState(false);
  const [autoChecking, setAutoChecking] = useState(false);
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
    const handleWalletUpdated = () => {
      void loadWallet();
    };
    window.addEventListener('rental:wallet-updated', handleWalletUpdated);
    return () => {
      controller.abort();
      window.removeEventListener('rental:wallet-updated', handleWalletUpdated);
    };
  }, [loadWallet]);

  // Tự động kiểm tra giao dịch SePay mỗi 5 giây khi đang mở mã VietQR ở trạng thái PENDING
  const pendingSePayTopUpId =
    view === 'DETAIL' && !demo && topUp?.status === 'PENDING' && resolveMethod(topUp) === 'SEPAY'
      ? topUp.id
      : null;

  useEffect(() => {
    if (!pendingSePayTopUpId) return undefined;
    let cancelled = false;

    const pollOnce = async () => {
      if (cancelled || inFlight.current) return;
      inFlight.current = true;
      setAutoChecking(true);
      try {
        const result = await checkWalletTopUp(pendingSePayTopUpId);
        if (cancelled) return;
        if (result?.status === 'CONFIRMED') {
          setTopUp(result);
          setError('');
          setFeedback('Nạp tiền thành công! Số dư tài khoản đã được cập nhật.');
          await loadWallet();
        }
      } catch {
        // Bỏ qua lỗi mạng tạm thời trong lúc poll nền và tự thử lại ở chu kỳ tiếp theo
      } finally {
        inFlight.current = false;
        if (!cancelled) setAutoChecking(false);
      }
    };

    const timer = setInterval(() => {
      void pollOnce();
    }, AUTO_CHECK_INTERVAL_MS);

    return () => {
      cancelled = true;
      clearInterval(timer);
      setAutoChecking(false);
    };
  }, [pendingSePayTopUpId, loadWallet]);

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
    setMethod('SEPAY');
    setError('');
    setFeedback('');
    setView(nextView);
  };

  const showTopUp = entry => {
    setTopUp(entry);
    setView('DETAIL');
  };

  const redirectToOnlineGateway = async (entry, selectedMethod) => {
    const orderInfo = `WALLET ${entry.reference}`;
    try {
      localStorage.setItem('rental_pending_payment', JSON.stringify({
        type: 'WALLET',
        code: entry.reference,
        total: Number(entry.amount),
        method: selectedMethod,
        timestamp: Date.now(),
      }));
    } catch {
      // Ignore storage quota errors
    }
    const invoiceId = Date.now() % 100000000;
    const redirectUrl = selectedMethod === 'VNPAY'
      ? await createVNPayPaymentUrl({ invoiceId, amount: Number(entry.amount), orderInfo })
      : await createMoMoPaymentUrl({ invoiceId, amount: Number(entry.amount), orderInfo });
    window.location.href = redirectUrl;
  };

  const create = event => {
    event.preventDefault();
    const value = Number(amount);
    if (!Number.isSafeInteger(value) || value < 1 || value > 999999999999) {
      setError('Vui lòng nhập số tiền nguyên dương bằng VND.');
      return;
    }
    void run(async () => {
      if (demo) {
        showTopUp(demo.create(value));
        await loadWallet();
        return;
      }
      const entry = await createWalletTopUp(value, method);
      await loadWallet();
      if (method === 'VNPAY' || method === 'MOMO') {
        await redirectToOnlineGateway(entry, method);
        return;
      }
      showTopUp(entry);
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

  const submitLabel = busy
    ? (method === 'SEPAY' ? 'Đang tạo mã…' : `Đang chuyển sang ${method}…`)
    : demo
      ? 'Tạo giao dịch thử'
      : method === 'VNPAY'
        ? 'Nạp qua VNPay'
        : method === 'MOMO'
          ? 'Nạp qua MoMo'
          : 'Tạo mã QR SePay';

  const detailMethod = resolveMethod(topUp);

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
        {wallet && !wallet.topUpAvailable && <p className="mt-1 text-xs text-slate-500">Cổng nạp tiền chưa được cấu hình.</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        {loadError && <button type="button" onClick={() => loadWallet()} className={secondaryButton}>Tải lại số dư</button>}
        {wallet && (
          <>
            <button type="button" onClick={() => open('HISTORY')} className={secondaryButton}>Lịch sử nạp</button>
            <button type="button" disabled={!wallet.topUpAvailable} onClick={() => open('CREATE')} className={`${primaryButton} flex items-center gap-2`}>
              <Wallet className="h-4 w-4" /> Nạp tiền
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
            <form onSubmit={create} className="space-y-3.5">
              <div>
                <label htmlFor="wallet-amount" className="block text-sm font-medium text-slate-700 mb-1">Số tiền nạp (VND)</label>
                <input
                  id="wallet-amount"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max="999999999999"
                  step="1"
                  required
                  placeholder="Ví dụ: 500000"
                  value={amount}
                  onChange={event => setAmount(event.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold text-slate-900 focus:outline-none focus:border-indigo-500"
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {PRESET_AMOUNTS.map(preset => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setAmount(String(preset))}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 text-[11px] font-bold text-slate-700 border border-slate-200 cursor-pointer"
                    >
                      +{preset.toLocaleString('vi-VN')}đ
                    </button>
                  ))}
                </div>
              </div>

              {!demo && (
                <div>
                  <span className="block text-xs font-bold text-slate-700 mb-1.5">Chọn cổng thanh toán</span>
                  <div className="grid grid-cols-3 gap-2">
                    {GATEWAYS.map(gw => {
                      const Icon = gw.icon;
                      const active = method === gw.id;
                      return (
                        <button
                          key={gw.id}
                          type="button"
                          onClick={() => setMethod(gw.id)}
                          className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                            active
                              ? 'border-indigo-600 bg-indigo-50 text-indigo-900 ring-2 ring-indigo-500/20'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 font-extrabold text-xs">
                            <Icon className="w-4 h-4 shrink-0" />
                            <span>{gw.label}</span>
                          </div>
                          <div className="text-[10px] opacity-75 mt-0.5">{gw.subtitle}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {!demo && method === 'VNPAY' && (
                <div className="p-2.5 rounded-xl bg-sky-50 border border-sky-200 text-[11px] text-sky-900 space-y-0.5">
                  <div className="font-bold">Thẻ test VNPay Sandbox ({VNPAY_TEST_CARD.bank}):</div>
                  <div>Số thẻ: <strong className="font-mono">{VNPAY_TEST_CARD.cardNumber}</strong> · Tên: <strong>{VNPAY_TEST_CARD.cardHolder}</strong></div>
                  <div>Ngày phát hành: <strong className="font-mono">{VNPAY_TEST_CARD.issueDate}</strong> · OTP: <strong className="font-mono">{VNPAY_TEST_CARD.otp}</strong></div>
                </div>
              )}

              {!demo && method === 'MOMO' && (
                <div className="p-2.5 rounded-xl bg-pink-50 border border-pink-200 text-[11px] text-pink-900 space-y-0.5">
                  <div className="font-bold">Thông tin test MoMo Sandbox:</div>
                  <div>Thẻ ATM nội địa: <strong className="font-mono">{MOMO_TEST_ACCOUNT.atmCard}</strong> · Chủ thẻ: <strong>{MOMO_TEST_ACCOUNT.cardHolder}</strong></div>
                  <div>Ngày phát hành: <strong className="font-mono">{MOMO_TEST_ACCOUNT.cardDate}</strong> · OTP: <strong className="font-mono">{MOMO_TEST_ACCOUNT.otp}</strong></div>
                </div>
              )}

              <button type="submit" disabled={busy} className={`${primaryButton} w-full py-2.5 text-center`}>
                {submitLabel}
              </button>
            </form>
          )}
          {view === 'HISTORY' && (
            <div className="space-y-3 max-h-80 overflow-y-auto text-sm">
              {Boolean(wallet?.payments?.length) && (
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Thanh toán bằng số dư ví</div>
                  <ul className="divide-y divide-slate-100">
                    {wallet.payments.map(p => (
                      <li key={p.id} className="flex items-center justify-between gap-2 py-2.5 px-1">
                        <div>
                          <div className="flex items-center gap-2">
                            <strong className="text-rose-700">-{vnd.format(p.amount)}</strong>
                            <span className="px-1.5 py-0.5 rounded bg-purple-50 text-[10px] font-bold text-purple-700">
                              {p.invoiceType === 'DEPOSIT' ? 'Đặt cọc' : 'Hóa đơn'} {p.invoiceCode}
                            </span>
                          </div>
                          <span className="text-xs text-slate-500 block">{new Date(p.createdAt).toLocaleString('vi-VN')}</span>
                        </div>
                        <span className="text-emerald-700 font-bold text-xs">Đã trừ ví</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Giao dịch nạp tiền</div>
                <ul className="divide-y divide-slate-100">
                  {!wallet?.topUps?.length && <li className="py-2 text-slate-500">Chưa có giao dịch nạp tiền.</li>}
                  {wallet?.topUps?.map(entry => {
                    const entryMethod = resolveMethod(entry);
                    const isRefund = entryMethod === 'REFUND';
                    return (
                      <li key={entry.id}>
                        <button type="button" onClick={() => showTopUp(entry)} className="flex w-full items-center justify-between gap-2 py-3 text-left cursor-pointer hover:bg-slate-50 px-1 rounded-lg">
                          <span>
                            <span className="flex items-center gap-2">
                              <strong className={isRefund ? 'text-emerald-700' : ''}>{isRefund ? '+' : ''}{vnd.format(entry.amount)}</strong>
                              <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${isRefund ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                                {isRefund ? 'Hoàn tiền chỉ số' : entryMethod}
                              </span>
                            </span>
                            <span className="text-xs text-slate-500 block">{new Date(entry.createdAt).toLocaleString('vi-VN')}</span>
                          </span>
                          <span className={entry.status === 'CONFIRMED' ? 'text-emerald-700 font-bold text-xs' : 'text-amber-700 font-semibold text-xs'}>
                            {entry.status === 'CONFIRMED' ? (isRefund ? 'Đã hoàn tiền' : 'Đã nạp') : 'Chờ xác nhận'}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          )}
          {view === 'DETAIL' && topUp && (
            <div className="space-y-3 text-sm text-slate-700">
              {topUp.status === 'CONFIRMED' && (
                <div role="status" className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-emerald-900">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                  <div>
                    <p className="font-bold">{detailMethod === 'REFUND' ? 'Hoàn tiền chỉ số thành công!' : 'Nạp tiền thành công!'}</p>
                    <p className="mt-0.5 text-xs text-emerald-800">
                      Đã cộng {vnd.format(topUp.amount)} vào số dư tài khoản của bạn.
                    </p>
                  </div>
                </div>
              )}
              {topUp.status === 'PENDING' && !demo && detailMethod === 'SEPAY' && (
                <img className="mx-auto h-52 w-52 object-contain" alt="Mã VietQR nạp tiền"
                  src={generateSePayQrUrl({
                    accountNumber: topUp.accountNumber, bank: topUp.bank, amount: topUp.amount, content: topUp.reference,
                  })} />
              )}
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-xl bg-slate-50 p-3 text-xs">
                <dt>Cổng nạp</dt><dd className="font-bold">{METHOD_LABELS[detailMethod] || detailMethod}</dd>
                <dt>Số tiền</dt><dd className="font-bold">{vnd.format(topUp.amount)}</dd>
                {!demo && detailMethod === 'SEPAY' && (
                  <>
                    <dt>Ngân hàng</dt><dd>{topUp.bank}</dd>
                    <dt>Tài khoản nhận</dt><dd>{topUp.accountNumber}</dd>
                  </>
                )}
                <dt>Nội dung</dt><dd className="break-all font-mono">{topUp.reference}</dd>
                <dt>Trạng thái</dt>
                <dd className={topUp.status === 'CONFIRMED' ? 'font-bold text-emerald-700' : 'font-semibold text-amber-700'}>
                  {topUp.status === 'CONFIRMED' ? 'Đã hoàn thành' : 'Chờ thanh toán'}
                </dd>
              </dl>
              {topUp.status === 'PENDING' && detailMethod === 'SEPAY' && (
                <>
                  <p className="text-xs text-slate-600">{demo
                    ? 'Mô phỏng bước thanh toán VietQR để thử cập nhật số dư.'
                    : 'Chuyển đúng số tiền và nội dung. Hệ thống tự động kiểm tra mỗi 5 giây và báo hoàn thành ngay khi nhận được tiền.'}</p>
                  {!demo && (
                    <p role="status" className="flex items-center gap-2 text-xs font-medium text-indigo-700">
                      <Loader2 className={`h-3.5 w-3.5 ${autoChecking ? 'animate-spin' : ''}`} />
                      <span>{autoChecking ? 'Đang kiểm tra giao dịch từ SePay…' : 'Đang chờ nhận tiền (tự động kiểm tra mỗi 5 giây)…'}</span>
                    </p>
                  )}
                  <button type="button" disabled={busy} onClick={check} className={primaryButton}>
                    {busy ? 'Đang kiểm tra…' : demo ? 'Mô phỏng chuyển khoản' : 'Kiểm tra ngay'}
                  </button>
                </>
              )}
              {topUp.status === 'PENDING' && (detailMethod === 'VNPAY' || detailMethod === 'MOMO') && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => run(() => redirectToOnlineGateway(topUp, detailMethod))}
                  className={`${primaryButton} inline-flex items-center gap-1.5`}
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Tiếp tục thanh toán qua {detailMethod === 'VNPAY' ? 'VNPay' : 'MoMo'}</span>
                </button>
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
