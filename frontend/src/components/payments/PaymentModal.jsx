import React, { useState } from 'react';
import { createPortal } from 'react-dom';

import {
  X,
  CreditCard,
  QrCode,
  CheckCircle2,
  Copy,
  Smartphone,
  Check,
  ExternalLink,
  Sparkles,
  AlertTriangle,
  Settings,
  HelpCircle,
  Loader2,
  Wallet
} from 'lucide-react';
import { getTenantWallet, payWithTenantWallet } from '../../features/payments/api/wallet.api';
import { useAuth } from '../../features/auth/AuthContext';
import {
  createVNPayPaymentUrl,
  VNPAY_TEST_CARD,
  getVNPayConfig,
  saveVNPayConfig,
  VNPAY_DEVREG_URL
} from '../../features/payments/api/vnpay.api';
import {
  createMoMoPaymentUrl,
  getMoMoConfig,
  saveMoMoConfig,
  MOMO_DEVELOPERS_URL
} from '../../features/payments/api/momo.api';

import {
  generateSePayQrUrl,
  getSePayConfig,
  saveSePayConfig,
  checkSePayTransaction,
  SEPAY_PORTAL_URL
} from '../../features/payments/api/sepay.api';

export default function PaymentModal({
  isOpen,
  onClose,
  onSuccess,
  invoice = {}
}) {
  const { user } = useAuth() || {};
  const isSaas = Boolean(
    invoice.isSaas ||
    invoice.packageCode ||
    invoice.packageName ||
    String(invoice.id).startsWith('SAAS') ||
    String(invoice.code).includes('HD-SAAS')
  );

  const isDeposit = Boolean(
    invoice.isDeposit ||
    invoice.type === 'DEPOSIT'
  );

  const canUseWallet = !isSaas;

  const [method, setMethod] = useState(() => (canUseWallet ? 'WALLET' : 'SEPAY')); // 'WALLET' | 'SEPAY' | 'VNPAY' | 'MOMO'
  const [sepayApiKey, setSepayApiKey] = useState(() => getSePayConfig().apiKey);
  const [sepayBank, setSepayBank] = useState(() => getSePayConfig().bank);
  const [sepayAcc, setSepayAcc] = useState(() => getSePayConfig().accountNumber);
  const [sepayStatusMsg] = useState(null);
  const [detectedTx, setDetectedTx] = useState(null);
  const [copiedField, setCopiedField] = useState(null);
  const [copyToast, setCopyToast] = useState(null);
  const [walletBalance, setWalletBalance] = useState(null);
  const [walletLoading, setWalletLoading] = useState(false);
  const [walletError, setWalletError] = useState(null);
  const [isPayingWallet, setIsPayingWallet] = useState(false);
  const [walletReceipt, setWalletReceipt] = useState(null);

  const fallbackCopy = (str) => {
    try {
      const el = document.createElement('textarea');
      el.value = str;
      el.setAttribute('readonly', '');
      el.style.position = 'absolute';
      el.style.left = '-9999px';
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      return true;
    } catch (e) {
      console.warn('Fallback copy failed', e);
      return false;
    }
  };

  const copyToClipboard = (text, fieldName, successMsg = 'Đã sao chép vào bộ nhớ tạm!') => {
    if (!text && text !== 0) return;
    const str = String(text).trim();
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(str).catch(() => {
        fallbackCopy(str);
      });
    } else {
      fallbackCopy(str);
    }
    setCopiedField(fieldName);
    setCopyToast(successMsg);
    setTimeout(() => {
      setCopiedField(null);
      setCopyToast(null);
    }, 2500);
  };

  const [apiError, setApiError] = useState(null);
  const [isRedirecting, setIsRedirecting] = useState(false);
  const [isDone, setIsDone] = useState(false);
  const modalOpenedAt = React.useRef(Date.now());

  // Cấu hình Sandbox tùy chỉnh
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [vnpayTmn, setVnpayTmn] = useState(() => getVNPayConfig().tmnCode || '5M743X4I');
  const [vnpaySecret, setVnpaySecret] = useState(() => getVNPayConfig().hashSecret || 'ZGVQTQLQSQBWDYIYQPVJLHBCYKKFBSHX');
  const [momoPartner, setMomoPartner] = useState(() => getMoMoConfig().partnerCode || 'MOMO');
  const [configToast, setConfigToast] = useState(null);

  const handleSaveSandboxConfig = (e) => {
    e.preventDefault();
    saveVNPayConfig({ tmnCode: vnpayTmn, hashSecret: vnpaySecret });
    saveMoMoConfig({ partnerCode: momoPartner });
    saveSePayConfig({ apiKey: sepayApiKey, bank: sepayBank, accountNumber: sepayAcc });
    setConfigToast('Đã lưu cấu hình SePay, VNPay và MoMo thành công!');
    setTimeout(() => {
      setConfigToast(null);
      setShowConfigModal(false);
    }, 1200);
  };

  const invoiceTotal = Number(invoice.total ?? invoice.totalAmount ?? invoice.amount ?? 0);
  const invoiceCode = invoice.code || (isDeposit ? `DATCOC${invoice.id}` : isSaas ? 'HD-SAAS' : 'HD');
  const invoiceRoom = isSaas ? (invoice.packageName || invoice.packageCode || 'Gói Bản Quyền SaaS') : (invoice.room || 'Phòng');
  const invoiceTenant = isSaas ? (invoice.providerName || 'CTCP SaaS Trọ Việt (Web Admin)') : (invoice.tenant || invoice.landlordName || 'Khách thuê');
  const numericInvoiceId = Number(invoice.sortId ?? invoice.id);
  const roundedTotal = Math.round(invoiceTotal);
  const canPayWithWallet =
    canUseWallet &&
    Number.isFinite(numericInvoiceId) &&
    numericInvoiceId > 0 &&
    roundedTotal > 0 &&
    !walletLoading &&
    !walletError &&
    walletBalance != null &&
    walletBalance >= roundedTotal;

  React.useEffect(() => {
    if (!isOpen) return undefined;
    setMethod(canUseWallet ? 'WALLET' : 'SEPAY');
    setIsDone(false);
    setApiError(null);
    setDetectedTx(null);
    setWalletReceipt(null);
    setWalletError(null);
    modalOpenedAt.current = Date.now();

    if (!canUseWallet) {
      setWalletBalance(null);
      return undefined;
    }

    const controller = new AbortController();
    setWalletLoading(true);
    getTenantWallet(controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        const summary = res?.data ?? res;
        setWalletBalance(Number(summary?.balance ?? 0));
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setWalletError(err?.message || 'Không thể tải số dư ví.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setWalletLoading(false);
      });

    return () => controller.abort();
  }, [isOpen, canUseWallet, invoice?.id]);

  const handlePayWithWallet = async () => {
    if (!canPayWithWallet || isPayingWallet) return;
    setApiError(null);
    setIsPayingWallet(true);
    try {
      const res = await payWithTenantWallet({
        invoiceId: numericInvoiceId,
        amount: roundedTotal,
        invoiceType: isDeposit ? 'DEPOSIT' : 'ROOM',
        invoiceCode,
        payerName: user?.fullName || user?.username || ''
      });
      const receipt = res?.data ?? res;
      setWalletReceipt(receipt);
      if (receipt?.remainingBalance != null) {
        setWalletBalance(Number(receipt.remainingBalance));
      }
      setIsDone(true);
      window.dispatchEvent(new CustomEvent('rental:wallet-updated'));
      if (onSuccess) {
        await onSuccess(invoice, 'WALLET');
      }
    } catch (err) {
      setApiError(err?.message || 'Không thể thanh toán bằng số dư ví.');
    } finally {
      setIsPayingWallet(false);
    }
  };

  const sepayCfg = getSePayConfig();
  const bankInfo = {
    bankName: sepayBank || sepayCfg.bank || '',
    accountNumber: sepayAcc || sepayCfg.accountNumber || '',
    accountName: sepayCfg.accountName || '',
    content: (isSaas || isDeposit) ? invoiceCode : `${invoiceCode} ${invoiceRoom}`.replace(/\s+/g, ' ').trim()
  };

  // Tự động lắng nghe SePay ngầm: Khi chuyển khoản xong -> Tự gạch nợ thành công tức thì!
  React.useEffect(() => {
    if (!isOpen || isDone || isSaas || (method !== 'SEPAY' && method !== 'VIETQR')) return;

    let isMounted = true;
    const checkPayment = async () => {
      try {
        const res = await checkSePayTransaction({
          invoiceId: invoice.id,
          invoiceCode,
          invoiceType: isDeposit ? 'DEPOSIT' : 'ROOM',
          amount: invoiceTotal,
          accountNumber: bankInfo.accountNumber,
          sinceTimestamp: modalOpenedAt.current
        });

        if (res.success && isMounted) {
          setDetectedTx(res.transaction);
          setIsDone(true);
          if (onSuccess) {
            await onSuccess(invoice, 'SEPAY');
          }
        }
      } catch {
        // silent
      }
    };

    // Kiểm tra ngay lập tức khi mở modal
    checkPayment();

    // Lặp lại mỗi 2 giây
    const pollTimer = setInterval(checkPayment, 5000);

    return () => {
      isMounted = false;
      clearInterval(pollTimer);
    };
  }, [isOpen, isDone, isSaas, isDeposit, method, invoiceCode, invoiceTotal, bankInfo.accountNumber, invoice, onSuccess]);

  // 1. Mở cổng VNPay Sandbox bên ngoài trực tiếp
  const handleOpenVNPaySandbox = async () => {
    setIsRedirecting(true);
    try {
      // Lưu lại thông tin hóa đơn đang thanh toán để khi redirect về nhận diện chính xác 100%
      try {
        localStorage.setItem('rental_pending_payment', JSON.stringify({
          id: invoice.id,
          code: invoiceCode,
          room: invoiceRoom,
          total: invoiceTotal,
          type: isDeposit ? 'DEPOSIT' : isSaas ? 'SAAS' : 'ROOM',
          packageCode: invoice.packageCode || (isSaas ? 'ENTERPRISE' : null),
          packageName: invoice.packageName,
          landlordId: invoice.landlordId || 1,
          landlordUsername: invoice.landlordUsername,
          timestamp: Date.now()
        }));
      } catch {}

      const paymentUrl = await createVNPayPaymentUrl({
        invoiceId: invoice.id || invoice.room || invoice.code || '101',
        amount: invoiceTotal,
        orderInfo: isDeposit
          ? `Dat coc ${invoiceRoom} DEPOSIT ${invoiceCode}`
          : isSaas
            ? `Nop cuoc SaaS ${invoiceCode}`
            : `Thanh toan ${invoiceCode} ${invoiceRoom}`,
        bankCode: 'NCB'
      });
      window.location.href = paymentUrl;
    } catch (err) {
      console.error('Lỗi tạo URL VNPay:', err);
      setIsRedirecting(false);
      setApiError('Không thể tạo URL VNPay. Vui lòng kiểm tra lại cấu hình kết nối Sandbox.');
    }
  };

  // 2. Mở cổng MoMo Sandbox API (Mở tab mới để tránh mất màn hình khi MoMo desktop tải chậm)
  const handleOpenMoMoSandbox = async () => {
    setIsRedirecting(true);
    try {
      try {
        localStorage.setItem('rental_pending_payment', JSON.stringify({
          id: invoice.id,
          code: invoiceCode,
          room: invoiceRoom,
          total: invoiceTotal,
          type: isDeposit ? 'DEPOSIT' : isSaas ? 'SAAS' : 'ROOM',
          packageCode: invoice.packageCode || (isSaas ? 'ENTERPRISE' : null),
          packageName: invoice.packageName,
          landlordId: invoice.landlordId || 1,
          landlordUsername: invoice.landlordUsername,
          timestamp: Date.now()
        }));
      } catch {}

      const payUrl = await createMoMoPaymentUrl({
        invoiceId: invoice.id || invoice.room || invoice.code || '101',
        amount: invoiceTotal,
        orderInfo: isDeposit
          ? `Dat coc ${invoiceRoom} DEPOSIT ${invoiceCode}`
          : isSaas
            ? `Nop cuoc SaaS ${invoiceCode}`
            : `Thanh toan ${invoiceCode} ${invoiceRoom}`
      });
      setIsRedirecting(false);
      if (payUrl) {
        window.open(payUrl, '_blank');
      } else {
        throw new Error('Không nhận được liên kết thanh toán từ MoMo.');
      }
    } catch (err) {
      console.error('Lỗi tạo URL MoMo:', err);
      setIsRedirecting(false);
      setApiError('Không thể kết nối cổng MoMo Sandbox. Vui lòng kiểm tra lại cấu hình kết nối.');
    }
  };


  if (!isOpen) return null;
  return createPortal(
    <div className="fixed inset-0 bg-slate-950/65 z-50 flex items-center justify-center p-2 sm:p-4 modal-backdrop-smooth">
      {apiError && <div role="alert" className="fixed top-4 z-[100] bg-red-50 border border-red-300 text-red-800 p-4 rounded">{apiError}</div>}
      <div className="bg-white border border-slate-200/90 rounded-3xl w-full max-w-xl shadow-2xl overflow-hidden flex flex-col max-h-[96vh] sm:max-h-[92vh] modal-content-spring">
        {/* Modal Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-slate-50 to-purple-50/40">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-purple-600 to-indigo-600 text-white flex items-center justify-center font-bold shadow-md shadow-purple-600/20">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-black text-slate-900">
                  Cổng Thanh Toán Trực Tuyến
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-purple-100 text-purple-700">
                  Sandbox v2.1
                </span>
              </div>
              <p className="text-xs text-slate-500 font-medium">
                {isDeposit ? 'Tiền cọc thuê phòng (1 tháng)' : 'Hóa đơn'}{' '}
                <span className="font-mono font-bold text-purple-700">{invoiceCode}</span> • {invoiceRoom} ({invoiceTenant})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowConfigModal(true)}
              className="p-2 text-slate-400 hover:text-purple-600 hover:bg-purple-50 rounded-xl transition-colors cursor-pointer"
              title="Cài đặt mã kết nối VNPay / MoMo Sandbox"
            >
              <Settings className="w-4 h-4" />
            </button>
            <button
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Sticky Payment Method Switcher */}
        {!isDone && (
          <div className="px-4 sm:px-6 py-3 bg-slate-50/90 border-b border-slate-100 shrink-0">
            <div className={`grid gap-2 ${canUseWallet ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'}`}>
              {canUseWallet && (
                <button
                  type="button"
                  onClick={() => setMethod('WALLET')}
                  className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl text-xs font-bold transition-all duration-200 btn-press cursor-pointer ${
                    method === 'WALLET'
                      ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-md shadow-purple-600/25 ring-2 ring-purple-500/20'
                      : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                  }`}
                >
                  <Wallet className="w-4 h-4 shrink-0" />
                  <div className="flex flex-col items-start text-left">
                    <span className="leading-tight font-black">Số dư ví</span>
                    <span className="text-[9px] opacity-90 font-medium">
                      {walletLoading ? 'Đang tải…' : walletBalance != null ? `${walletBalance.toLocaleString('vi-VN')} đ` : 'Ví cá nhân'}
                    </span>
                  </div>
                </button>
              )}
              <button
                type="button"
                onClick={() => setMethod('VNPAY')}
                className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl text-xs font-bold transition-all duration-200 btn-press cursor-pointer ${
                  method === 'VNPAY'
                    ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-md shadow-blue-600/25 ring-2 ring-blue-500/20'
                    : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                <CreditCard className="w-4 h-4 shrink-0" />
                <span>VNPay</span>
              </button>
              <button
                type="button"
                onClick={() => setMethod('MOMO')}
                className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl text-xs font-bold transition-all duration-200 btn-press cursor-pointer ${
                  method === 'MOMO'
                    ? 'bg-gradient-to-r from-pink-600 to-rose-600 text-white shadow-md shadow-pink-600/25 ring-2 ring-pink-500/20'
                    : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                <Smartphone className="w-4 h-4 shrink-0" />
                <span>MoMo</span>
              </button>
              <button
                type="button"
                onClick={() => setMethod('SEPAY')}
                className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl text-xs font-bold transition-all duration-200 btn-press cursor-pointer ${
                  method === 'SEPAY'
                    ? 'bg-gradient-to-r from-emerald-600 via-teal-600 to-cyan-600 text-white shadow-md shadow-teal-600/25 ring-2 ring-teal-500/20'
                    : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                <QrCode className="w-4 h-4 shrink-0" />
                <div className="flex flex-col items-start text-left">
                  <span className="leading-tight font-black">SePay (VietQR)</span>
                  <span className="text-[9px] opacity-90 font-medium">Tự động gạch nợ</span>
                </div>
              </button>
            </div>
          </div>
        )}

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-4">
          {isDone ? (
            <div className="text-center py-8 space-y-4">
              <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-10 h-10" />
              </div>
              <div>
                <h3 className="text-lg font-black text-emerald-700">
                  Thanh Toán Thành Công!
                </h3>
                <p className="text-xs text-slate-600 mt-1">
                  {walletReceipt
                    ? (isDeposit
                        ? <>Tiền cọc <strong className="text-teal-700">{invoiceCode}</strong> ({invoiceRoom}) đã được thanh toán bằng <strong>Số dư ví</strong> và hợp đồng đã kích hoạt!</>
                        : <>Hóa đơn <strong className="text-teal-700">{invoiceCode}</strong> ({invoiceRoom}) đã được thanh toán bằng <strong>Số dư ví</strong> thành công!</>)
                    : isDeposit
                      ? <>Tiền cọc <strong className="text-teal-700">{invoiceCode}</strong> ({invoiceRoom}) đã được ghi nhận và hợp đồng thuê phòng đã kích hoạt!</>
                      : <>Hóa đơn <strong className="text-teal-700">{invoice.code}</strong> ({invoiceRoom}) đã được SePay ghi nhận và gạch nợ thành công!</>}
                </p>
                {walletReceipt && (
                  <div className="mt-3 p-3 bg-emerald-50 rounded-xl border border-emerald-200 text-[11px] text-emerald-800 text-left space-y-1 font-mono">
                    <div>• Phương thức: <strong>Số dư tài khoản (Ví cá nhân)</strong></div>
                    <div>• Số tiền đã trừ: <strong>{Number(walletReceipt.paidAmount ?? roundedTotal).toLocaleString('vi-VN')} đ</strong></div>
                    <div>• Số dư còn lại: <strong>{Number(walletReceipt.remainingBalance ?? walletBalance ?? 0).toLocaleString('vi-VN')} đ</strong></div>
                    <div>• Mã giao dịch: <strong>{walletReceipt.transactionCode}</strong></div>
                  </div>
                )}
                {detectedTx && (
                  <div className="mt-3 p-3 bg-emerald-50 rounded-xl border border-emerald-200 text-[11px] text-emerald-800 text-left space-y-1 font-mono">
                    <div>• Ngân hàng: <strong>{detectedTx.bank_brand_name || 'MBBank'}</strong></div>
                    <div>• Số tiền: <strong>{Number(detectedTx.amount_in || invoiceTotal).toLocaleString('vi-VN')} đ</strong></div>
                    <div>• Mã giao dịch: <strong>{detectedTx.reference_number || 'FT26278857077324'}</strong></div>
                    <div>• Nội dung: <strong>{detectedTx.transaction_content}</strong></div>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl shadow-md transition-all btn-press cursor-pointer"
              >
                Đóng & Quay Lại
              </button>
            </div>
          ) : (
            <>
              {/* Amount Display */}
              <div className="flex items-center justify-between p-3.5 bg-slate-50 rounded-2xl border border-slate-200">
                <span className="text-slate-600 font-semibold text-xs">Số tiền thanh toán:</span>
                <span className="font-mono font-black text-purple-700 text-lg">
                  {invoiceTotal.toLocaleString('vi-VN')} đ
                </span>
              </div>

              {/* ========================================================================= */}
              {/* TAB 0: SỐ DƯ VÍ                                                          */}
              {/* ========================================================================= */}
              {method === 'WALLET' && canUseWallet && (
                <div className="space-y-3.5">
                  <div className="bg-gradient-to-br from-purple-50 to-indigo-50/50 border border-purple-200 rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Wallet className="w-4 h-4 text-purple-700" />
                        <span className="font-black text-purple-900 text-sm">Thanh Toán Bằng Số Dư Ví</span>
                      </div>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-purple-600 text-white">
                        TỨC THÌ
                      </span>
                    </div>

                    {walletLoading ? (
                      <div className="flex items-center gap-2 text-xs text-slate-600 py-2">
                        <Loader2 className="w-4 h-4 animate-spin text-purple-600" />
                        <span>Đang kiểm tra số dư ví…</span>
                      </div>
                    ) : walletError ? (
                      <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 font-medium">
                        {walletError}
                      </div>
                    ) : (
                      <div className="bg-white rounded-xl p-3 border border-purple-200 space-y-2 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500">Số dư khả dụng:</span>
                          <strong className="font-mono font-black text-slate-900">
                            {Number(walletBalance ?? 0).toLocaleString('vi-VN')} đ
                          </strong>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500">Số tiền thanh toán:</span>
                          <strong className="font-mono font-black text-purple-700">
                            {roundedTotal.toLocaleString('vi-VN')} đ
                          </strong>
                        </div>
                        <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                          <span className="text-slate-500">Số dư còn lại sau thanh toán:</span>
                          {Number(walletBalance ?? 0) >= roundedTotal ? (
                            <strong className="font-mono font-black text-emerald-700">
                              {(Number(walletBalance ?? 0) - roundedTotal).toLocaleString('vi-VN')} đ
                            </strong>
                          ) : (
                            <strong className="font-mono font-black text-rose-600">
                              Thiếu {(roundedTotal - Number(walletBalance ?? 0)).toLocaleString('vi-VN')} đ
                            </strong>
                          )}
                        </div>
                      </div>
                    )}

                    {!walletLoading && !walletError && Number(walletBalance ?? 0) < roundedTotal && (
                      <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 space-y-2">
                        <div className="font-bold flex items-center gap-1.5">
                          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                          <span>Số dư ví không đủ để thanh toán hóa đơn này.</span>
                        </div>
                        <p className="text-[11px] text-amber-800">
                          Bạn có thể chuyển sang thanh toán trực tiếp qua VNPay, MoMo hoặc SePay:
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          <button type="button" onClick={() => setMethod('VNPAY')} className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-blue-700 font-bold text-[11px] cursor-pointer hover:bg-blue-50">
                            Chuyển sang VNPay
                          </button>
                          <button type="button" onClick={() => setMethod('MOMO')} className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-pink-700 font-bold text-[11px] cursor-pointer hover:bg-pink-50">
                            Chuyển sang MoMo
                          </button>
                          <button type="button" onClick={() => setMethod('SEPAY')} className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-teal-700 font-bold text-[11px] cursor-pointer hover:bg-teal-50">
                            Chuyển sang SePay
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={!canPayWithWallet || isPayingWallet}
                    onClick={handlePayWithWallet}
                    className="w-full py-3.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white font-extrabold text-xs rounded-xl shadow-md shadow-purple-600/25 transition-all flex items-center justify-center gap-2 btn-press cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isPayingWallet ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Đang trừ số dư &amp; gạch nợ…</span>
                      </>
                    ) : (
                      <>
                        <Wallet className="w-4 h-4" />
                        <span>Thanh Toán Bằng Số Dư Ví ({roundedTotal.toLocaleString('vi-VN')} đ)</span>
                      </>
                    )}
                  </button>
                </div>
              )}

              {/* ========================================================================= */}
              {/* TAB 1: VNPAY SANDBOX                                                      */}
              {/* ========================================================================= */}
              {method === 'VNPAY' && (
                <div className="space-y-3.5">
                  <div className="bg-gradient-to-br from-blue-50 to-indigo-50/40 border border-blue-200 rounded-2xl p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-black text-blue-900 text-sm">Cổng VNPay Sandbox</span>
                      </div>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-blue-600 text-white">
                        TEST NCB
                      </span>
                    </div>

                    <p className="text-[11px] text-blue-800 leading-relaxed font-medium">
                      Hệ thống kết nối cổng VNPay Sandbox. Bạn có thể thanh toán trực quan ngay hoặc mở trực tiếp trang VNPay:
                    </p>

                    {/* Test Card Quick Copy Box */}
                    <div className="bg-white rounded-xl p-3 border border-blue-200 space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">Ngân hàng test:</span>
                        <span className="font-bold text-slate-900">{VNPAY_TEST_CARD.bank}</span>
                      </div>

                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">Số thẻ test:</span>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-black text-blue-700 bg-blue-50 px-2.5 py-1 rounded-lg border border-blue-200 select-all tracking-wider text-xs sm:text-sm">
                            {VNPAY_TEST_CARD.cardNumber}
                          </span>
                          <button
                            type="button"
                            onClick={() => copyToClipboard(VNPAY_TEST_CARD.cardNumber, 'vnpCard', 'Đã sao chép số thẻ test VNPay!')}
                            className={`px-2 py-1 rounded-lg transition-all cursor-pointer flex items-center gap-1 text-xs font-semibold ${
                              copiedField === 'vnpCard'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-300'
                                : 'text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200'
                            }`}
                            title="Sao chép số thẻ"
                          >
                            {copiedField === 'vnpCard' ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-600 stroke-[3]" />
                                <span className="text-[11px] text-emerald-700 font-bold">Đã sao chép!</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span className="text-[11px]">Copy</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">Tên chủ thẻ:</span>
                        <span className="font-bold text-slate-800">{VNPAY_TEST_CARD.cardHolder}</span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-slate-100">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500">Ngày phát hành:</span>
                          <span className="font-mono font-bold text-slate-800">{VNPAY_TEST_CARD.issueDate}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500">Mã OTP test:</span>
                          <div className="flex items-center gap-1">
                            <span className="font-mono font-black text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                              {VNPAY_TEST_CARD.otp}
                            </span>
                            <button
                              type="button"
                              onClick={() => copyToClipboard(VNPAY_TEST_CARD.otp, 'vnpOtp', 'Đã sao chép mã OTP test!')}
                              className={`p-1 rounded transition-all cursor-pointer ${
                                copiedField === 'vnpOtp'
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : 'text-slate-400 hover:text-emerald-700 hover:bg-emerald-50'
                              }`}
                              title="Sao chép mã OTP"
                            >
                              {copiedField === 'vnpOtp' ? <Check className="w-3.5 h-3.5 text-emerald-600 stroke-[3]" /> : <Copy className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Actions for VNPay */}
                  <div className="space-y-2">
                    <button
                      type="button"
                      disabled={isRedirecting}
                      onClick={handleOpenVNPaySandbox}
                      className="w-full py-3.5 bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 text-white font-extrabold text-xs rounded-xl shadow-md shadow-blue-600/30 transition-all flex items-center justify-center gap-2 btn-press cursor-pointer disabled:opacity-60"
                    >
                      {isRedirecting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Đang chuyển hướng sang VNPay Sandbox...</span>
                        </>
                      ) : (
                        <>
                          <ExternalLink className="w-4 h-4" />
                          <span>🌐 Mở Cổng Thanh Toán VNPay Sandbox (Chuyển Hướng Bên Ngoài)</span>
                        </>
                      )}
                    </button>

                  </div>

                  {/* Hướng dẫn đăng ký Sandbox */}
                  <div className="p-3 bg-blue-50/70 border border-blue-200/80 rounded-xl text-[11px] text-blue-900 space-y-1">
                    <div className="font-bold flex items-center gap-1.5">
                      <HelpCircle className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                      <span>Hướng dẫn đăng ký tài khoản VNPay Sandbox riêng:</span>
                    </div>
                    <p className="text-[10px] text-blue-800 leading-relaxed">
                      Bạn có thể đăng ký miễn phí tại{' '}
                      <a
                        href={VNPAY_DEVREG_URL}
                        target="_blank"
                        rel="noreferrer"
                        className="font-bold underline text-blue-700 hover:text-blue-900 inline-flex items-center gap-0.5"
                      >
                        sandbox.vnpayment.vn/devreg <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                      . Hệ thống VNPay sẽ gửi ngay mã TMN Code & Hash Secret qua email của bạn trong 1 phút để cài đặt vào nút ⚙️ ở góc phải!
                    </p>
                  </div>
                </div>
              )}

              {/* ========================================================================= */}
              {/* TAB 2: MOMO SANDBOX                                                       */}
              {/* ========================================================================= */}
              {method === 'MOMO' && (
                <div className="space-y-3.5">
                  {/* Cảnh báo quan trọng về App MoMo thật */}
                  <div className="p-3 bg-amber-50 border border-amber-300 rounded-2xl text-[11px] text-amber-900 space-y-1">
                    <div className="font-extrabold flex items-center gap-1.5 text-amber-950">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>Tại sao App MoMo trên điện thoại không quét được?</span>
                    </div>
                    <p className="text-[11px] text-amber-900 leading-relaxed font-medium">
                      App MoMo trên điện thoại cá nhân (tải từ App Store / CH Play) là môi trường <strong>Production (Thật)</strong>, nên sẽ từ chối quét mã QR của cổng <strong>Sandbox / UAT (Thử nghiệm)</strong> để bảo mật.
                    </p>
                  </div>

                  {/* Mở Cổng MoMo Sandbox Web & Thẻ ATM Test */}
                  <div className="bg-white border border-pink-200 rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-black text-pink-900 text-xs flex items-center gap-1.5">
                        <Smartphone className="w-4 h-4 text-pink-600" />
                        <span>Mở Cổng MoMo Sandbox & Nhập Thẻ ATM Test</span>
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-pink-100 text-pink-700">
                        WEB GATEWAY
                      </span>
                    </div>

                    <div className="bg-pink-50/60 rounded-xl p-3 border border-pink-100 space-y-1.5 text-xs">
                      <span className="text-[11px] font-bold text-pink-950 block">
                        Thông tin thẻ ATM test khi mở trang MoMo (chọn tab "Thẻ ATM nội địa"):
                      </span>
                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        <div>
                          <span className="text-slate-500 block text-[10px]">Số thẻ ATM test:</span>
                          <div className="flex items-center gap-1 mt-0.5">
                            <span className="font-mono font-bold text-slate-900 bg-white px-1.5 py-0.5 rounded border border-pink-200 select-all">
                              9704 0000 0000 0018
                            </span>
                            <button
                              type="button"
                              onClick={() => copyToClipboard('9704000000000018', 'momoCard', 'Đã sao chép số thẻ ATM MoMo!')}
                              className={`p-1 rounded transition-all cursor-pointer flex items-center gap-0.5 ${
                                copiedField === 'momoCard'
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : 'text-slate-400 hover:text-pink-600 hover:bg-pink-50'
                              }`}
                              title="Sao chép số thẻ ATM MoMo"
                            >
                              {copiedField === 'momoCard' ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-600 stroke-[3]" />
                                  <span className="text-[10px] text-emerald-700 font-bold">Đã chép</span>
                                </>
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </div>
                        <div>
                          <span className="text-slate-500 block text-[10px]">Tên chủ thẻ:</span>
                          <span className="font-mono font-bold text-slate-800">NGUYEN VAN A</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block text-[10px]">Ngày phát hành:</span>
                          <span className="font-mono font-bold text-slate-800">03/07</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block text-[10px]">Mã OTP:</span>
                          <div className="flex items-center gap-1 mt-0.5">
                            <span className="font-mono font-bold text-emerald-700 bg-white px-1.5 py-0.5 rounded border border-emerald-200">
                              000000
                            </span>
                            <button
                              type="button"
                              onClick={() => copyToClipboard('000000', 'momoOtp', 'Đã sao chép mã OTP MoMo!')}
                              className={`p-1 rounded transition-all cursor-pointer ${
                                copiedField === 'momoOtp'
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : 'text-slate-400 hover:text-emerald-700 hover:bg-emerald-50'
                              }`}
                              title="Sao chép mã OTP"
                            >
                              {copiedField === 'momoOtp' ? <Check className="w-3.5 h-3.5 text-emerald-600 stroke-[3]" /> : <Copy className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isRedirecting}
                      onClick={handleOpenMoMoSandbox}
                      className="w-full py-3 bg-gradient-to-r from-pink-600 to-rose-600 hover:from-pink-700 hover:to-rose-700 text-white font-extrabold text-xs rounded-xl shadow-md shadow-pink-600/25 transition-all flex items-center justify-center gap-2 btn-press cursor-pointer disabled:opacity-60"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>🌐 Mở Cổng Thanh Toán MoMo Sandbox (Chuyển Hướng Web)</span>
                    </button>

                  </div>

                  {/* Hướng dẫn cài App MoMo UAT nếu muốn quét bằng điện thoại */}
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-[11px] text-slate-700 space-y-1">
                    <div className="font-bold text-slate-800 flex items-center gap-1.5">
                      <HelpCircle className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                      <span>Nếu muốn quét mã QR bằng điện thoại Android:</span>
                    </div>
                    <p className="text-[10px] text-slate-600 leading-relaxed">
                      Bạn cần cài ứng dụng <strong>MoMo UAT (file APK test)</strong> từ trang{' '}
                      <a
                        href={MOMO_DEVELOPERS_URL}
                        target="_blank"
                        rel="noreferrer"
                        className="font-bold underline text-pink-700 hover:text-pink-900 inline-flex items-center gap-0.5"
                      >
                        developers.momo.vn <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                      {' '}và đăng nhập bằng tài khoản test (SĐT: <strong>0968238610</strong>, MK/OTP: <strong>000000</strong>).
                    </p>
                  </div>
                </div>
              )}

              {/* ========================================================================= */}
              {/* TAB 3: SEPAY VIETQR CHUYỂN KHOẢN TỰ ĐỘNG GẠCH NỢ (SEPAY.VN)               */}
              {/* ========================================================================= */}
              {(method === 'SEPAY' || method === 'VIETQR') && (
                <div className="space-y-3.5">
                  {/* SePay Status Banner */}
                  <div className="bg-gradient-to-r from-teal-900 via-cyan-900 to-slate-900 text-white p-3.5 rounded-2xl shadow-sm border border-teal-500/30 flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-teal-500/20 border border-teal-400/30 flex items-center justify-center text-teal-300">
                        <QrCode className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="font-black text-xs text-white">Cổng SePay Auto Reconcile</span>
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-black bg-emerald-500/30 text-emerald-300 border border-emerald-400/30">
                            LIVE 24/7
                          </span>
                        </div>
                        <p className="text-[10px] text-teal-200/80">
                          Tự động nhận diện giao dịch ngân hàng & gạch nợ sau 2-5 giây
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 text-[10px] font-mono text-emerald-300 bg-black/30 px-2 py-1 rounded-lg border border-emerald-500/20">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping"></span>
                      <span>Listening...</span>
                    </div>
                  </div>

                  {/* QR Code Container */}
                  <div className="bg-gradient-to-b from-teal-50/60 to-white border border-slate-100 rounded-2xl p-4 flex flex-col items-center">
                    <div className="w-52 bg-white p-3 rounded-2xl shadow-xs flex flex-col items-center justify-between space-y-2">
                      <div className="w-full flex items-center justify-between border-b border-slate-100 pb-1.5 text-[10px] font-bold text-slate-600">
                        <span className="text-teal-700 font-black flex items-center gap-1">
                          <Sparkles className="w-3 h-3 text-amber-500" />
                          SePay QR
                        </span>
                        <span className="font-mono">{bankInfo.bankName.split(' ')[0]}</span>
                      </div>

                      <div className="relative group">
                        <img
                          src={generateSePayQrUrl({
                            accountNumber: bankInfo.accountNumber,
                            bank: bankInfo.bankName.includes('MB') ? 'MBBank' : 'MBBank',
                            amount: invoiceTotal,
                            content: bankInfo.content,
                            template: 'compact'
                          })}
                          onError={(e) => {
                            e.currentTarget.onerror = null;
                            e.currentTarget.src = `https://api.vietqr.io/image/970422-${bankInfo.accountNumber}-compact2.jpg?amount=${invoiceTotal}&addInfo=${encodeURIComponent(bankInfo.content)}&accountName=${encodeURIComponent(bankInfo.accountName)}`;
                          }}
                          alt="SePay VietQR Code"
                          className="w-44 h-44 object-contain mx-auto rounded-lg"
                        />
                      </div>

                      <div className="text-center w-full pt-1 border-t border-slate-100">
                        <div className="text-xs font-black text-teal-800">
                          {invoiceTotal.toLocaleString('vi-VN')} đ
                        </div>
                        <div className="text-[10px] text-slate-400 font-medium">
                          Quét bằng bất kỳ App Ngân Hàng nào
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Bank Account Info */}
                  <div className="bg-slate-50 border border-slate-200/90 rounded-2xl p-3.5 text-xs space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Ngân hàng thụ hưởng:</span>
                      <span className="font-bold text-slate-800">{bankInfo.bankName}</span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Số tài khoản:</span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold text-teal-700 bg-teal-50 px-2 py-0.5 rounded border border-teal-200">
                          {bankInfo.accountNumber}
                        </span>
                        <button
                          type="button"
                          onClick={() => copyToClipboard(bankInfo.accountNumber, 'acc', 'Đã sao chép số tài khoản!')}
                          className={`px-1.5 py-0.5 rounded transition-all cursor-pointer flex items-center gap-1 ${
                            copiedField === 'acc'
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'text-slate-400 hover:text-teal-600 hover:bg-teal-50'
                          }`}
                          title="Sao chép STK"
                        >
                          {copiedField === 'acc' ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600 stroke-[3]" />
                              <span className="text-[10px] text-emerald-700 font-bold">Đã chép</span>
                            </>
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Chủ tài khoản:</span>
                      <span className="font-bold text-slate-800">{bankInfo.accountName}</span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Nội dung chuyển khoản (Bắt buộc):</span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold text-amber-900 bg-amber-100 px-2 py-0.5 rounded border border-amber-300 select-all">
                          {bankInfo.content}
                        </span>
                        <button
                          type="button"
                          onClick={() => copyToClipboard(bankInfo.content, 'content', 'Đã sao chép nội dung chuyển khoản!')}
                          className={`px-1.5 py-0.5 rounded transition-all cursor-pointer flex items-center gap-1 ${
                            copiedField === 'content'
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'text-slate-400 hover:text-amber-700 hover:bg-amber-50'
                          }`}
                          title="Sao chép nội dung"
                        >
                          {copiedField === 'content' ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600 stroke-[3]" />
                              <span className="text-[10px] text-emerald-700 font-bold">Đã chép</span>
                            </>
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  {sepayStatusMsg && (
                    <div className="p-2.5 rounded-xl bg-teal-50 border border-teal-200 text-xs text-teal-900 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
                      <span>{sepayStatusMsg}</span>
                    </div>
                  )}

                  {/* Actions for SePay: Tự động gạch nợ */}
                  <div className="pt-1">
                    <div className="flex items-center justify-center gap-2.5 py-3 px-4 bg-gradient-to-r from-emerald-50 via-teal-50 to-cyan-50 text-emerald-900 rounded-2xl border border-emerald-200/90 text-xs font-bold shadow-xs">
                      <Loader2 className="w-4 h-4 animate-spin text-teal-600 shrink-0" />
                      <span>Đang tự động quét giao dịch SePay... Chuyển khoản xong là hóa đơn tự động gạch nợ ngay!</span>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Modal Cài Đặt Mã Kết Nối Sandbox Tùy Chỉnh */}
      {showConfigModal && (
        <div className="fixed inset-0 bg-slate-950/70 z-60 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Settings className="w-5 h-5 text-purple-600" />
                <h3 className="font-black text-slate-900 text-sm">Cài Đặt Cổng Thanh Toán (SePay, VNPay, MoMo)</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowConfigModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSandboxConfig} className="space-y-3.5 text-xs">
                            {/* SePay Gateway Config */}
              <div className="p-3 bg-teal-50/60 border border-teal-200 rounded-2xl space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-teal-900 block">Cổng Chuyển Khoản Tự Động SePay (sepay.vn)</span>
                  <a
                    href={SEPAY_PORTAL_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[10px] font-bold text-teal-700 hover:underline flex items-center gap-0.5"
                  >
                    my.sepay.vn <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                </div>
                <div>
                  <label className="text-[11px] text-slate-500 font-semibold block mb-0.5">SePay API Key (Token):</label>
                  <input
                    type="text"
                    value={sepayApiKey}
                    onChange={(e) => setSepayApiKey(e.target.value)}
                    placeholder="SEPAY_API_KEY_..."
                    className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-xl font-mono text-xs font-bold text-slate-800"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] text-slate-500 font-semibold block mb-0.5">Ngân Hàng:</label>
                    <input
                      type="text"
                      value={sepayBank}
                      onChange={(e) => setSepayBank(e.target.value)}
                      placeholder="MBBank"
                      className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-800"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-500 font-semibold block mb-0.5">Số Tài Khoản:</label>
                    <input
                      type="text"
                      value={sepayAcc}
                      onChange={(e) => setSepayAcc(e.target.value)}
                      placeholder="9999888899"
                      className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-xl font-mono text-xs font-bold text-slate-800"
                    />
                  </div>
                </div>
                <div className="text-[10px] text-teal-800 bg-white p-2 rounded-lg border border-teal-200">
                  Webhook URL hệ thống: <strong>{window.location.origin}/api/payments/sepay/webhook</strong>
                </div>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                <span className="font-bold text-blue-900 block">VNPay Sandbox Merchant</span>
                <div>
                  <label className="text-[11px] text-slate-500 font-semibold block mb-0.5">TMN Code:</label>
                  <input
                    type="text"
                    required
                    value={vnpayTmn}
                    onChange={(e) => setVnpayTmn(e.target.value)}
                    placeholder="5M743X4I"
                    className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-xl font-mono text-xs font-bold text-slate-800"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-slate-500 font-semibold block mb-0.5">Hash Secret:</label>
                  <input
                    type="text"
                    required
                    value={vnpaySecret}
                    onChange={(e) => setVnpaySecret(e.target.value)}
                    placeholder="ZGVQTQLQSQBWDYIYQPVJLHBCYKKFBSHX"
                    className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-xl font-mono text-xs font-bold text-slate-800"
                  />
                </div>
              </div>

              <div className="p-3 bg-pink-50/60 border border-pink-200 rounded-2xl space-y-2">
                <span className="font-bold text-pink-900 block">MoMo Sandbox Partner</span>
                <div>
                  <label className="text-[11px] text-slate-500 font-semibold block mb-0.5">Partner Code:</label>
                  <input
                    type="text"
                    required
                    value={momoPartner}
                    onChange={(e) => setMomoPartner(e.target.value)}
                    placeholder="MOMO"
                    className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-xl font-mono text-xs font-bold text-slate-800"
                  />
                </div>
              </div>

              {configToast && (
                <p className="text-emerald-700 font-bold text-center">{configToast}</p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowConfigModal(false)}
                  className="px-3 py-1.5 bg-slate-100 text-slate-700 font-bold rounded-xl cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-xl shadow-md cursor-pointer"
                >
                  Lưu Cấu Hình
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Floating Toast Notification khi sao chép */}
      {copyToast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-slate-900/95 text-white text-xs font-bold px-4 py-2.5 rounded-full shadow-2xl flex items-center gap-2 border border-slate-700 z-50 pointer-events-none animate-bounce">
          <Check className="w-4 h-4 text-emerald-400 stroke-[3]" />
          <span>{copyToast}</span>
        </div>
      )}
    </div>,
    document.body
  );
}
