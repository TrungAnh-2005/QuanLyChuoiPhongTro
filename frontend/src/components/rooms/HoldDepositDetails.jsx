import { useEffect, useState } from 'react';
import { depositProgress, requestStatusLabel } from '../../features/rooms/room.rules.js';

export default function HoldDepositDetails({ request, isOwnerTenant = true, onPayDeposit = null }) {
  const { required, paid, remaining } = depositProgress(request);
  const money = amount => `${amount.toLocaleString('vi-VN')} đ`;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (request.status !== 'HOLDING' || !request.holdExpiresAt) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [request.status, request.holdExpiresAt]);
  const secondsLeft = Math.max(0, Math.floor((new Date(request.holdExpiresAt).getTime() - now) / 1000));
  const isDepositApproved = Boolean(request.depositApproved) || paid > 0;
  const pillLabel = request.status === 'HOLDING'
    ? (isOwnerTenant
        ? 'Bạn đang đặt cọc'
        : (isDepositApproved ? 'Đã duyệt cọc • Chờ thanh toán' : 'Chờ chủ trọ xác nhận cọc'))
    : requestStatusLabel(request.status);

  return <div className="space-y-3 text-xs">
    <div className="flex flex-wrap justify-between gap-2 font-bold">
      <span>Phòng {request.roomNumber || request.targetRoom || request.targetRoomId}</span>
      <span className="px-2.5 py-1 bg-amber-100 text-amber-800 rounded-lg border border-amber-200">{pillLabel}</span>
    </div>
    <dl className="space-y-2 bg-slate-50 border border-slate-200 p-3 rounded-xl">
      <div className="flex justify-between gap-3"><dt>Tiền cọc (1 tháng tiền thuê)</dt><dd className="font-bold">{money(required)}</dd></div>
      <div className="flex justify-between gap-3"><dt>Đã thanh toán</dt><dd className="font-bold text-emerald-700">{money(paid)}</dd></div>
      <div className="flex justify-between gap-3"><dt>Còn phải nộp</dt><dd className="font-bold">{money(remaining)}</dd></div>
    </dl>
    {request.holdExpiresAt && <p>Hạn giữ phòng: <strong>{new Date(request.holdExpiresAt).toLocaleString('vi-VN')}</strong></p>}
    {request.status === 'HOLDING' && request.holdExpiresAt && (
      <p className="text-amber-800">
        {secondsLeft > 0
          ? `Còn ${Math.floor(secondsLeft / 3600)} giờ ${Math.floor(secondsLeft % 3600 / 60)} phút ${secondsLeft % 60} giây`
          : 'Đã đến hạn giữ phòng. Đang chờ máy chủ cập nhật trạng thái.'}
      </p>
    )}
    {request.status === 'HOLDING' && !isDepositApproved && (
      <p className="text-slate-600 leading-relaxed">
        {isOwnerTenant
          ? 'Yêu cầu đặt cọc của bạn đã được gửi thông báo đến chủ trọ. Vui lòng chờ chủ trọ xác nhận cho đặt cọc để mở cổng thanh toán 1 tháng tiền phòng (VNPay, MoMo, SePay).'
          : 'Khách đang chờ bạn xác nhận cho phép đặt cọc (1 tháng tiền thuê). Sau khi bạn xác nhận, khách sẽ thanh toán trực tuyến qua VNPay, MoMo hoặc SePay.'}
      </p>
    )}
    {request.status === 'HOLDING' && isDepositApproved && (
      <div className="space-y-2.5">
        <p className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold leading-relaxed">
          {isOwnerTenant
            ? `Chủ trọ đã xác nhận cho đặt cọc! Vui lòng thanh toán tiền cọc 1 tháng tiền phòng (${money(remaining)}) qua VNPay, MoMo hoặc SePay.`
            : `Đã xác nhận cho khách đặt cọc. Đang chờ khách thanh toán ${money(remaining)} qua VNPay, MoMo hoặc SePay.`}
        </p>
        {isOwnerTenant && onPayDeposit && remaining > 0 && (
          <button
            type="button"
            onClick={() => onPayDeposit(request)}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white font-bold shadow-sm transition-all btn-press cursor-pointer"
          >
            Thanh toán cọc ngay ({money(remaining)} • VNPay / MoMo / SePay)
          </button>
        )}
      </div>
    )}
    {['CANCELLED', 'EXPIRED'].includes(request.status) && paid > 0 && (
      <p className="text-amber-800">Đã ghi nhận {money(paid)}. Liên hệ quản lý để đối soát và xử lý hoàn tiền.</p>
    )}
  </div>;
}
