import Modal from '../shared/Modal.jsx';
import { CheckCircle2 } from 'lucide-react';
import { LogOut } from 'lucide-react';
import { X } from 'lucide-react';
import { AlertTriangle } from 'lucide-react';
import { Zap } from 'lucide-react';

export default function LeaveRoomModal({
  agreedForfeitLeave,
  allRoommatesRejected = false,
  handleCancelTransfer,
  handleForceCheckout,
  handleSendLeave,
  hasPendingCheckoutRequest = false,
  hasUnpaidBillsForLeave,
  isRepresentative,
  leaveError,
  leaveModal,
  leaveReason,
  leaveSubmitting,
  leaveSuccess,
  leaveSuccessMode = 'LEFT',
  myRoomNumber,
  onPayInvoice,
  otherRoommates = [],
  outgoingPendingTransfer = null,
  rejectedSuccessorIds = new Set(),
  selectedSuccessor,
  setAgreedForfeitLeave,
  setLeaveModal,
  setLeaveReason,
  setLeaveSuccess,
  setLeaveSuccessMode,
  setSelectedSuccessor,
  totalUnpaidForLeave,
  unpaidInvoicesForLeave,
}) {
  const close = () => {
    if (leaveSubmitting) return;
    setLeaveModal(null);
    setLeaveSuccess(false);
    setLeaveSuccessMode?.('LEFT');
    setAgreedForfeitLeave(false);
    setLeaveReason('');
  };
  const needsTransferSelection = isRepresentative && otherRoommates.length > 0 && !allRoommatesRejected;
  const isForceCheckoutMode = isRepresentative && otherRoommates.length > 0 && allRoommatesRejected;
  const canSubmit = !leaveSubmitting
    && !outgoingPendingTransfer
    && !(isForceCheckoutMode && hasPendingCheckoutRequest)
    && agreedForfeitLeave
    && !hasUnpaidBillsForLeave
    && (!needsTransferSelection || (Boolean(selectedSuccessor) && !rejectedSuccessorIds.has(String(selectedSuccessor))));
  const roomLabel = typeof leaveModal === 'string' ? leaveModal : leaveModal?.number;

  return (<Modal
        isOpen={!!leaveModal}
        onClose={close}
        maxWidth="max-w-md"
      >
        {leaveModal && (
          <div>
            {leaveSuccess ? (
              <div className="text-center py-6">
                <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto mb-4 success-pop-icon">
                  <CheckCircle2 className="w-8 h-8 stroke-[2.5]" />
                </div>
                <h3 className="text-lg font-bold text-slate-900 mb-1">
                  {leaveSuccessMode === 'TRANSFER_PENDING'
                    ? 'Đã Gửi Yêu Cầu Bàn Giao Hợp Đồng!'
                    : leaveSuccessMode === 'FORCE_CHECKOUT'
                    ? 'Đã Gửi Yêu Cầu Cưỡng Chế Trả Phòng!'
                    : 'Đã Rời Phòng Thành Công!'}
                </h3>
                <p className="text-xs text-slate-500 mb-4 max-w-xs mx-auto">
                  {leaveSuccessMode === 'TRANSFER_PENDING' ? (
                    <>
                      Yêu cầu bàn giao quyền đại diện <strong className="text-purple-700">Phòng {roomLabel}</strong> đã được gửi. Hợp đồng và quyền cư trú của bạn chỉ thay đổi sau khi bạn cùng phòng bấm <strong>Đồng ý tiếp nhận</strong>.
                    </>
                  ) : leaveSuccessMode === 'FORCE_CHECKOUT' ? (
                    <>
                      Vì không có thành viên nào đồng ý tiếp nhận hợp đồng, đơn cưỡng chế trả toàn bộ <strong className="text-rose-700">Phòng {roomLabel}</strong> đã được gửi tới Ban Quản Lý và thông báo cho cả phòng.
                    </>
                  ) : (
                    <>
                      Bạn đã rút tên khỏi <strong className="text-emerald-700">Phòng {roomLabel}</strong>. Danh sách phòng đang thuê đã được cập nhật.
                    </>
                  )}
                </p>

                <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 mb-5 text-left text-xs space-y-2">
                  <div className="flex justify-between">
                    <span className="text-slate-600">Phòng:</span>
                    <span className="font-bold text-slate-900">{roomLabel}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Tình trạng:</span>
                    <span className="font-bold text-emerald-700">
                      {leaveSuccessMode === 'TRANSFER_PENDING'
                        ? 'Chờ người tiếp nhận xác nhận'
                        : leaveSuccessMode === 'FORCE_CHECKOUT'
                        ? 'Đã gửi đơn cưỡng chế trả phòng'
                        : 'Đã cập nhật cổng khách thuê'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Bạn cùng phòng:</span>
                    <span className="font-semibold text-slate-800">
                      {leaveSuccessMode === 'TRANSFER_PENDING'
                        ? 'Đang chờ phản hồi đồng ý/từ chối'
                        : leaveSuccessMode === 'FORCE_CHECKOUT'
                        ? 'Đã gửi thông báo tới cả phòng'
                        : 'Không bị ảnh hưởng'}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={close}
                  className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-all shadow-md btn-press cursor-pointer"
                >
                  Đóng Thông Báo
                </button>
              </div>
            ) : (
              <div>
                <div className="flex items-center justify-between pb-3.5 border-b border-slate-100">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center font-bold">
                      <LogOut className="w-5 h-5 text-amber-600" />
                    </div>
                    <div>
                      <h3 className="font-bold text-base text-slate-900">
                        Rời Khỏi Phòng Thuê (Cá Nhân)
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        Phòng {roomLabel}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={leaveSubmitting}
                    onClick={close}
                    className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 btn-press-ghost cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="my-3 p-3.5 bg-amber-50 rounded-2xl border border-amber-200 text-xs text-amber-900 space-y-1.5">
                  <div className="flex items-center gap-1.5 font-bold text-amber-950">
                    <span>🚪</span>
                    <span>Quyền lợi Rời phòng cá nhân</span>
                  </div>
                  <p className="text-[11px] text-amber-800 leading-relaxed">
                    {isRepresentative && otherRoommates.length > 0 ? (
                      <>
                        Bạn là người đại diện đứng tên hợp đồng phòng <strong>{roomLabel}</strong>. Yêu cầu chuyển giao hợp đồng cần <strong>bạn cùng phòng được chọn đồng ý tiếp nhận</strong> thì bạn mới chính thức rời phòng.
                      </>
                    ) : (
                      <>
                        Bạn đang thực hiện rời khỏi phòng <strong>{roomLabel}</strong>. Thao tác này chỉ rút tên riêng của bạn khỏi phòng này, <strong>không yêu cầu bạn cùng phòng biểu quyết</strong> và <strong>không làm gián đoạn hợp đồng của các bạn cùng phòng khác</strong>.
                      </>
                    )}
                  </p>
                  <p className="text-[11px] text-rose-700 font-semibold pt-1 border-t border-amber-200/60">
                    ⚠️ Lưu ý: Tự nguyện rời phòng trước hạn sẽ không được hoàn lại tiền cọc cá nhân.
                  </p>
                </div>

                {hasUnpaidBillsForLeave ? (
                  <div className="my-3 p-3.5 bg-rose-50 rounded-2xl border-2 border-rose-200 text-xs text-rose-950 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 font-bold text-rose-900">
                        <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                        <span>Chưa đủ điều kiện rời phòng ({unpaidInvoicesForLeave.length} hóa đơn chưa nộp)</span>
                      </div>
                      <span className="font-extrabold font-mono text-rose-700 bg-rose-100 px-2 py-0.5 rounded-lg">
                        {totalUnpaidForLeave.toLocaleString('vi-VN')} đ
                      </span>
                    </div>
                    <p className="text-[11px] text-rose-800 leading-relaxed">
                      Theo quy định, phòng phải hoàn tất thanh toán toàn bộ hóa đơn tiền phòng &amp; sinh hoạt trước khi bất kỳ thành viên nào rời phòng:
                    </p>
                    <div className="space-y-1.5 pt-1">
                      {unpaidInvoicesForLeave.map((inv) => (
                        <div key={inv.id} className="p-2.5 bg-white/90 rounded-xl border border-rose-200 flex items-center justify-between text-xs">
                          <div>
                            <div className="font-bold text-slate-800">{inv.code} - {inv.title || 'Hóa đơn tiền phòng'}</div>
                            <div className="text-[11px] text-slate-500 font-mono font-bold text-rose-600">
                              {(Number(inv.totalAmount ?? inv.total) || 0).toLocaleString('vi-VN')} đ
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => onPayInvoice?.(inv)}
                            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-[11px] transition-all flex items-center gap-1 shadow-xs cursor-pointer btn-press"
                          >
                            <Zap className="w-3.5 h-3.5" />
                            <span>Thanh Toán Nhanh</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="my-3 p-3 bg-emerald-50 rounded-2xl border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="font-medium">
                      Phòng đã hoàn tất toàn bộ hóa đơn tiền phòng &amp; sinh hoạt. Đủ điều kiện rời phòng.
                    </span>
                  </div>
                )}

                {outgoingPendingTransfer ? (
                  <div className="my-3 p-4 bg-purple-50 border-2 border-purple-200 rounded-2xl text-xs space-y-2.5">
                    <div className="font-bold text-purple-950">
                      ⏳ Đang chờ {outgoingPendingTransfer.successorName || 'bạn cùng phòng'} xác nhận tiếp nhận Hợp đồng
                    </div>
                    <p className="text-[11px] text-purple-800 leading-relaxed">
                      Hợp đồng vẫn thuộc về bạn cho đến khi bạn cùng phòng bấm <strong>Đồng ý tiếp nhận</strong>. Nếu người này từ chối, bạn có thể chọn người khác hoặc cưỡng chế trả phòng khi không ai nhận.
                    </p>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        disabled={leaveSubmitting}
                        onClick={() => handleCancelTransfer?.(outgoingPendingTransfer.id)}
                        className="px-3.5 py-2 bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 rounded-xl font-bold text-[11px] cursor-pointer disabled:opacity-50"
                      >
                        Hủy yêu cầu bàn giao
                      </button>
                      <button
                        type="button"
                        onClick={close}
                        className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold text-[11px] cursor-pointer"
                      >
                        Đóng
                      </button>
                    </div>
                  </div>
                ) : (
                <form onSubmit={isForceCheckoutMode ? handleForceCheckout : handleSendLeave} aria-busy={leaveSubmitting} className="space-y-4 text-xs">
                  {isForceCheckoutMode ? (
                    <div className="p-3.5 bg-gradient-to-br from-rose-50 to-amber-50 border-2 border-rose-300 rounded-2xl space-y-2">
                      <div className="flex items-center gap-2 font-bold text-rose-950">
                        <span>🚨</span>
                        <span>Tất cả bạn cùng phòng đã từ chối nhận Hợp đồng</span>
                      </div>
                      <p className="text-[11px] text-rose-900 leading-relaxed">
                        Không có thành viên ở ghép nào đồng ý đứng tên tiếp quản Hợp đồng phòng {myRoomNumber}. Là người đứng tên Hợp đồng, bạn có quyền <strong>Cưỡng chế trả toàn bộ phòng</strong> để gửi đơn chấm dứt hợp đồng tới Ban Quản Lý.
                      </p>
                      <div className="text-[11px] text-rose-800 space-y-0.5 pt-1 border-t border-rose-200/70">
                        {otherRoommates.map((m) => (
                          <div key={m.id || m.tenantId}>• {m.fullName}: Đã từ chối tiếp nhận HĐ</div>
                        ))}
                      </div>
                      {hasPendingCheckoutRequest && (
                        <div className="text-[11px] font-bold text-amber-800 bg-amber-100 px-2.5 py-1.5 rounded-lg">
                          Phòng đã có đơn trả phòng đang chờ Quản lý xử lý.
                        </div>
                      )}
                    </div>
                  ) : isRepresentative && otherRoommates.length > 0 ? (
                    <div className="p-3.5 bg-gradient-to-br from-purple-50 to-indigo-50 border-2 border-purple-300 rounded-2xl space-y-2">
                      <div className="flex items-center gap-2 font-bold text-purple-950">
                        <span>👑</span>
                        <span>Bàn giao Hợp đồng đại diện (cần đồng ý)</span>
                      </div>
                      <p className="text-[11px] text-purple-900 leading-relaxed">
                        Bạn hiện là <strong>Người đại diện đứng tên Hợp đồng</strong> của phòng {myRoomNumber}. Chọn 1 bạn cùng phòng để gửi đề nghị tiếp nhận Hợp đồng. Nếu người đó đồng ý, quyền đại diện sẽ chuyển sang họ và bạn sẽ rời phòng; nếu tất cả từ chối, bạn có thể cưỡng chế trả toàn bộ phòng.
                      </p>
                      <div>
                        <label className="block font-bold text-purple-950 mb-1">
                          Chọn bạn cùng phòng nhận lại Hợp đồng:
                        </label>
                        <select
                          value={selectedSuccessor}
                          onChange={(e) => setSelectedSuccessor(e.target.value)}
                          className="w-full bg-white border border-purple-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-purple-500"
                          required
                        >
                          <option value="">-- Chọn thành viên tiếp quản hợp đồng --</option>
                          {otherRoommates.map((m) => {
                            const rejected = rejectedSuccessorIds.has(String(m.tenantId));
                            return (
                              <option key={m.id || m.fullName} value={m.tenantId} disabled={rejected}>
                                {m.fullName} ({m.phone || 'Thành viên phòng'}){rejected ? ' — Đã từ chối nhận HĐ' : ''}
                              </option>
                            );
                          })}
                        </select>
                      </div>
                      <p className="text-[10px] text-purple-700 italic pt-1 border-t border-purple-200/60">
                        💡 Khi người tiếp nhận bấm Đồng ý, Hợp đồng sẽ cập nhật người ký mới và giữ nguyên ngày hết hạn, tiền cọc cùng các điều khoản.
                      </p>
                    </div>
                  ) : null}

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Lý do bạn rời phòng:
                    </label>
                    <textarea
                      rows={3}
                      value={leaveReason}
                      onChange={(e) => setLeaveReason(e.target.value)}
                      placeholder="Ví dụ: Em chuyển chỗ làm/dọn ra ở riêng..."
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-900 focus:outline-none focus:bg-white focus:border-amber-500"
                    />
                  </div>

                  <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-xl">
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={agreedForfeitLeave}
                        onChange={(e) => setAgreedForfeitLeave(e.target.checked)}
                        className="mt-0.5 w-4 h-4 rounded text-amber-600 focus:ring-amber-500 border-slate-300 cursor-pointer"
                      />
                      <span className="text-xs text-amber-950 font-semibold leading-snug">
                        {isForceCheckoutMode
                          ? 'Tôi xác nhận gửi yêu cầu cưỡng chế trả toàn bộ phòng do không có thành viên nào đồng ý tiếp nhận hợp đồng.'
                          : 'Tôi xác nhận tự nguyện dọn ra ngoài, hoàn tất bàn giao và chấp nhận các điều khoản rời phòng cá nhân.'}
                      </span>
                    </label>
                  </div>

                  {leaveError && <p role="alert" className="text-rose-700 font-semibold">{leaveError}</p>}
                  <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                    <button
                      type="button"
                      disabled={leaveSubmitting}
                      onClick={close}
                      className="px-4 py-2 text-slate-600 hover:bg-slate-100 font-bold rounded-xl transition-colors btn-press-ghost"
                    >
                      Hủy bỏ
                    </button>
                    <button
                      type="submit"
                      disabled={!canSubmit}
                      className={`px-5 py-2.5 font-bold rounded-xl shadow-md transition-all btn-press flex items-center gap-1.5 cursor-pointer ${
                        canSubmit
                          ? isForceCheckoutMode
                            ? 'bg-rose-600 hover:bg-rose-700 text-white shadow-rose-600/30'
                            : 'bg-amber-600 hover:bg-amber-700 text-white shadow-amber-600/30'
                          : 'bg-slate-200 text-slate-400 cursor-not-allowed shadow-none'
                      }`}
                    >
                      <span>
                        {leaveSubmitting
                          ? 'Đang xử lý…'
                          : isForceCheckoutMode
                          ? 'Cưỡng Chế Trả Toàn Bộ Phòng'
                          : needsTransferSelection
                          ? 'Gửi Yêu Cầu Bàn Giao HĐ'
                          : 'Xác Nhận Rời Phòng'}
                      </span>
                    </button>
                  </div>
                </form>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>);
}
