import { useState } from 'react';
import { X, Pencil, Trash2, Check, Clock, AlertCircle } from 'lucide-react';
import Modal from '../shared/Modal.jsx';
import HoldDepositDetails from '../rooms/HoldDepositDetails.jsx';
import { isRentalRequest, requestStatusLabel } from '../../features/rooms/room.rules.js';

const REQUEST_TYPE_LABELS = {
  RENT: 'Đơn Thuê Phòng / Đặt Cọc',
  RENTAL: 'Đơn Thuê Phòng / Đặt Cọc',
  NEW_RENT: 'Đơn Thuê Phòng / Đặt Cọc',
  HOLD: 'Đơn Giữ Chỗ / Đặt Cọc',
  TRANSFER: 'Yêu Cầu Đổi Phòng',
  CHECKOUT: 'Đơn Trả Phòng',
  RETURN: 'Đơn Trả Phòng',
  RENEW_CONTRACT: 'Gia Hạn Hợp Đồng',
  ROOMMATE: 'Đăng Ký Ở Ghép',
};

export default function TenantRequestHistoryModal({
  isOpen,
  onClose,
  requests = [],
  tenantId,
  onUpdateRequest,
  onDeleteRequest,
}) {
  const [editingId, setEditingId] = useState(null);
  const [editDuration, setEditDuration] = useState('12');
  const [editNote, setEditNote] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  if (!isOpen) return null;

  const canEdit = (req) => {
    const paid = Number(req.paidDepositAmount || 0);
    return ['PENDING', 'HOLDING'].includes(req.status) && paid <= 0;
  };

  const canDelete = (req) => {
    const paid = Number(req.paidDepositAmount || 0);
    return req.status !== 'APPROVED' && paid <= 0;
  };

  const startEdit = (req) => {
    setError('');
    setFeedback('');
    setConfirmDeleteId(null);
    setEditingId(req.id);
    setEditDuration(String(req.durationMonths || 12));
    setEditNote(req.note || '');
  };

  const cancelEdit = () => {
    setEditingId(null);
    setError('');
  };

  const handleSaveEdit = async (req) => {
    const months = Number(editDuration);
    if (isRentalRequest(req) && (!Number.isFinite(months) || months < 1 || months > 120)) {
      setError('Thời hạn thuê phải từ 1 đến 120 tháng.');
      return;
    }
    setBusyId(req.id);
    setError('');
    setFeedback('');
    try {
      await onUpdateRequest(req.id, {
        tenantId: tenantId ?? req.tenantId,
        durationMonths: isRentalRequest(req) ? months : req.durationMonths,
        note: editNote.trim(),
      });
      setEditingId(null);
      setFeedback('Đã cập nhật yêu cầu thành công.');
    } catch (err) {
      setError(err?.message || 'Không thể cập nhật yêu cầu.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (req) => {
    setBusyId(req.id);
    setError('');
    setFeedback('');
    try {
      await onDeleteRequest(req.id, tenantId ?? req.tenantId);
      setConfirmDeleteId(null);
      if (editingId === req.id) setEditingId(null);
      setFeedback('Đã xóa yêu cầu thành công.');
    } catch (err) {
      setError(err?.message || 'Không thể xóa yêu cầu.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} maxWidth="max-w-lg">
      <div className="space-y-4 text-xs">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-indigo-600" />
            <h3 className="font-bold text-slate-900 text-sm">Lịch Sử Yêu Cầu Của Bạn ({requests.length})</h3>
          </div>
          <button
            type="button"
            aria-label="Đóng"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div role="alert" className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl flex items-center gap-2 font-medium">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {feedback && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-xl flex items-center gap-2 font-medium">
            <Check className="w-4 h-4 shrink-0" />
            <span>{feedback}</span>
          </div>
        )}

        <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
          {requests.length === 0 ? (
            <p className="text-center py-8 text-slate-400">Bạn chưa có yêu cầu nào.</p>
          ) : (
            requests.map((req) => {
              const isEditing = editingId === req.id;
              const isConfirmingDelete = confirmDeleteId === req.id;
              const isBusy = busyId === req.id;
              const statusTone =
                req.status === 'APPROVED'
                  ? 'bg-emerald-100 text-emerald-800'
                  : ['REJECTED', 'CANCELLED', 'EXPIRED'].includes(req.status)
                    ? 'bg-rose-100 text-rose-700'
                    : 'bg-amber-100 text-amber-800';

              return (
                <div key={req.id} className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-slate-900">
                        {REQUEST_TYPE_LABELS[req.type] || req.type}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Phòng: <span className="font-semibold text-slate-700">{req.targetRoom || req.roomNumber || req.currentRoom || `#${req.targetRoomId || ''}`}</span>
                        {req.durationMonths ? ` • Thời hạn: ${req.durationMonths} tháng` : ''}
                      </div>
                    </div>
                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${statusTone}`}>
                      {requestStatusLabel(req.status)}
                    </span>
                  </div>

                  {isRentalRequest(req) && <HoldDepositDetails request={req} />}

                  {!isEditing && req.note && (
                    <div className="text-[11px] text-slate-600 bg-white px-3 py-2 rounded-xl border border-slate-200/70">
                      <span className="font-semibold text-slate-500">Ghi chú: </span>
                      {req.note}
                    </div>
                  )}

                  {isEditing ? (
                    <div className="space-y-2.5 pt-2 border-t border-slate-200/70">
                      {isRentalRequest(req) && (
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            Thời hạn thuê (tháng)
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={120}
                            value={editDuration}
                            onChange={(e) => setEditDuration(e.target.value)}
                            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
                          />
                        </div>
                      )}
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Ghi chú yêu cầu
                        </label>
                        <textarea
                          rows={2}
                          value={editNote}
                          onChange={(e) => setEditNote(e.target.value)}
                          placeholder="Nhập ghi chú gửi quản lý..."
                          className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
                        />
                      </div>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={cancelEdit}
                          className="px-3 py-1.5 rounded-lg text-slate-600 hover:bg-slate-200/70 font-semibold cursor-pointer"
                        >
                          Hủy
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleSaveEdit(req)}
                          className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer disabled:opacity-60"
                        >
                          {isBusy ? 'Đang lưu...' : 'Lưu thay đổi'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    (canEdit(req) || canDelete(req)) && (
                      <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200/70">
                        {isConfirmingDelete ? (
                          <>
                            <span className="text-[11px] font-semibold text-rose-700 mr-auto">
                              Xác nhận xóa yêu cầu này?
                            </span>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2.5 py-1 rounded-lg text-slate-600 hover:bg-slate-200/70 font-semibold cursor-pointer"
                            >
                              Hủy
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDelete(req)}
                              className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer disabled:opacity-60"
                            >
                              {isBusy ? 'Đang xóa...' : 'Xóa luôn'}
                            </button>
                          </>
                        ) : (
                          <>
                            {canEdit(req) && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => startEdit(req)}
                                className="px-2.5 py-1 rounded-lg bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>Chỉnh sửa</span>
                              </button>
                            )}
                            {canDelete(req) && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  setError('');
                                  setFeedback('');
                                  setConfirmDeleteId(req.id);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Xóa</span>
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    )
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </Modal>
  );
}
