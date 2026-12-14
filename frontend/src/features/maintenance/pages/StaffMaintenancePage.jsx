import { useState, useMemo } from 'react';
import { Wrench, Plus, ShieldCheck, UserCheck, Phone } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { useData } from '../../../shared/data/RentalDataContext';
import Modal from '../../../components/shared/Modal';
import MaintenancePhotoPreview from '../../../components/maintenance/MaintenancePhotoPreview';
import MaintenanceRequestModal from '../../../components/maintenance/MaintenanceRequestModal';
import MaintenanceRequestList from '../../../components/maintenance/MaintenanceRequestList';
import { MAINTENANCE_CATEGORIES as CATEGORIES } from '../maintenance.categories.js';
import { buildMaintenanceItems } from '../maintenance.queue.js';

const DEFAULT_TICKET = {
  room: '',
  category: '',
  issue: '',
  tenant: 'Quản lý cơ sở',
  priority: 'MEDIUM',
  imageUrl: '',
};

export default function StaffMaintenancePage() {
  const { user } = useAuth();
  const {
    boardingHouses: apiBoardingHouses = [],
    tickets = [],
    meterDisputes = [],
    rooms = [],
    tenants = [],
    createTicket,
    updateTicketStatus,
    resolveMeterDispute,
    addMaintenanceFeeToInvoice,
  } = useData();
  const isAdmin = (user?.role || 'STAFF') === 'ADMIN';

  const staffHouseCodes = useMemo(() => {
    const houses = Array.isArray(apiBoardingHouses) ? apiBoardingHouses : [];
    if (isAdmin) return houses.map((h) => h.code);
    const u = (user?.username || '').toLowerCase();
    return houses
      .filter((h) => {
        if (user?.isTestMode) return true;
        if (h.ownerId != null && user?.id != null && String(h.ownerId) === String(user.id)) return true;
        const created = (h.createdBy || '').toLowerCase();
        const manager = (h.managerUsername || '').toLowerCase();
        return (created && created === u) || (manager && manager === u) || (user?.houseCode && h.code === user.houseCode);
      })
      .map((h) => h.code);
  }, [user, isAdmin, apiBoardingHouses]);

  const [showModal, setShowModal] = useState(false);
  const [assignModal, setAssignModal] = useState(null);
  const [selectedPhoto, setSelectedPhoto] = useState(null);
  const [disputeNotes, setDisputeNotes] = useState({});
  const [disputeReadings, setDisputeReadings] = useState({});
  const [busyDisputeId, setBusyDisputeId] = useState(null);
  const [disputeActionError, setDisputeActionError] = useState('');
  const [newTicket, setNewTicket] = useState(DEFAULT_TICKET);
  const [staffForm, setStaffForm] = useState({
    technicianName: '',
    technicianPhone: '',
    cost: 0,
    costBearer: 'LANDLORD',
    addToInvoice: true,
    status: 'IN_PROGRESS',
  });

  const displayedTickets = useMemo(() => {
    const belongsToStaff = (item, allowRoomPrefix = false) => {
      if (isAdmin) return true;
      if (!staffHouseCodes.length) return false;
      if (item.houseCode && staffHouseCodes.includes(item.houseCode)) return true;
      const roomObj = rooms.find((r) => (
        item.roomId != null
          ? String(r.id) === String(item.roomId)
          : (!item.houseCode && item.room && r.number === item.room)
      ));
      if (roomObj?.houseCode) return staffHouseCodes.includes(roomObj.houseCode);
      return Boolean(allowRoomPrefix && item.room?.startsWith('P.') && staffHouseCodes.includes('CS-01'));
    };

    return buildMaintenanceItems({
      tickets: tickets.filter((t) => belongsToStaff(t, true)),
      meterDisputes: meterDisputes.filter((d) => belongsToStaff(d)),
      rooms,
      boardingHouses: apiBoardingHouses,
      tenants,
    });
  }, [tickets, meterDisputes, staffHouseCodes, rooms, isAdmin, apiBoardingHouses, tenants]);

  const handleCreateTicket = async (e) => {
    try {
      e.preventDefault();
      if (!newTicket.issue.trim() || !newTicket.category) return;
      const targetRoomObj = rooms.find((r) => r.number === newTicket.room);
      await createTicket({
        ...newTicket,
        houseCode: targetRoomObj?.houseCode || staffHouseCodes[0] || null,
        tenant: newTicket.tenant || user?.fullName || 'Quản lý cơ sở',
        status: 'PENDING',
      });
      setShowModal(false);
      setNewTicket(DEFAULT_TICKET);
    } catch (error) {
      window.dispatchEvent(new CustomEvent('rental:api-error', { detail: error.message }));
      return { success: false, error: error.message };
    }
  };

  const handleSaveStaffAssignment = async (e) => {
    try {
      e.preventDefault();
      if (!assignModal) return;
      await updateTicketStatus(assignModal.id, staffForm.status, {
        cost: Number(staffForm.cost || 0),
        assignedTo: staffForm.technicianName,
        note: staffForm.technicianPhone || '',
      });
      if (staffForm.costBearer === 'TENANT' && staffForm.addToInvoice && staffForm.cost > 0 && addMaintenanceFeeToInvoice) {
        await addMaintenanceFeeToInvoice(assignModal.room, staffForm.cost, `Phí sửa chữa: ${assignModal.issue}`);
      }
      setAssignModal(null);
    } catch (error) {
      window.dispatchEvent(new CustomEvent('rental:api-error', { detail: error.message }));
      return { success: false, error: error.message };
    }
  };

  const openAssignModal = (ticket) => {
    setAssignModal(ticket);
    setStaffForm({
      technicianName: ticket.resolvedTechnician || '',
      technicianPhone: ticket.resolvedTechPhone || '',
      cost: Number(ticket.cost || 0),
      costBearer: ticket.costBearer || 'LANDLORD',
      status: ticket.status || 'IN_PROGRESS',
      addToInvoice: true,
    });
  };

  const handleResolveDispute = async (ticket, status) => {
    if (busyDisputeId) return;
    setBusyDisputeId(ticket.disputeId);
    setDisputeActionError('');
    try {
      const adjustedVal = status === 'RESOLVED'
        ? (disputeReadings[ticket.disputeId] ?? ticket.reportedReading)
        : null;
      await resolveMeterDispute(ticket.disputeId, status, disputeNotes[ticket.disputeId] || '', adjustedVal);
    } catch (error) {
      setDisputeActionError(error.message || 'Không thể cập nhật khiếu nại chỉ số.');
    } finally {
      setBusyDisputeId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Bảo trì &amp; Sự cố</h1>
          <p className="text-slate-500 text-sm mt-1 font-medium">
            Xử lý khiếu nại chỉ số và theo dõi các phiếu sửa chữa.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white text-sm font-bold rounded-xl shadow-md shadow-purple-600/25 transition-all btn-press cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Tạo Phiếu Sửa Chữa Mới</span>
        </button>
      </div>

      {isAdmin && (
        <div className="p-3.5 bg-slate-900 text-slate-100 rounded-2xl flex items-center justify-between gap-3 shadow-md border border-slate-700 text-xs">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-indigo-400 shrink-0" />
            <div>
              <span className="font-extrabold text-white">Chế độ Giám sát SLA Bảo trì (Platform Administrator):</span>
              <p className="text-[11px] text-slate-300 mt-0.5">
                Admin giám sát tổng hợp thời gian phản hồi sự cố &amp; SLA toàn chuỗi. Nghiệp vụ điều phối thợ sửa chữa và nghiệm thu thực tế do Chủ trọ (Staff) thực hiện độc lập.
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 bg-indigo-500/20 text-indigo-300 border border-indigo-400/30 rounded-lg text-[10px] font-black uppercase tracking-wider shrink-0">
            SLA MONITORING
          </span>
        </div>
      )}

      <MaintenanceRequestList
        items={displayedTickets}
        variant="staff"
        searchPlaceholder="Tìm số phòng, địa chỉ, người báo..."
        emptyDescription="Hiện không có phiếu báo hỏng nào khớp với bộ lọc hiện tại trong các cơ sở thuộc thẩm quyền của bạn."
        onSelectPhoto={setSelectedPhoto}
        renderRightPanel={(ticket) =>
          ticket.sourceType === 'METER_DISPUTE' ? (
            <div className="flex flex-col gap-3">
              <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Xử lý khiếu nại chỉ số</div>
              {ticket.resolutionNotes && (
                <p className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-slate-700">
                  <span className="font-bold">Ghi chú xử lý: </span>
                  {ticket.resolutionNotes}
                </p>
              )}
              {ticket.status === 'PENDING' ? (
                <>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Chỉ số sau đối soát ({ticket.category === 'ELECTRICITY' ? 'kWh' : 'm³'})
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      aria-label="Chỉ số sau đối soát"
                      value={disputeReadings[ticket.disputeId] ?? ticket.reportedReading ?? ticket.systemReading ?? ''}
                      onChange={(event) => setDisputeReadings((current) => ({ ...current, [ticket.disputeId]: event.target.value }))}
                      onClick={(event) => event.stopPropagation()}
                      className="w-full rounded-xl border border-amber-300 bg-amber-50/40 px-3 py-2 text-xs font-mono font-bold text-slate-900 focus:border-purple-500 focus:bg-white focus:outline-none"
                    />
                    <p className="mt-1 text-[11px] text-slate-500 leading-relaxed">
                      Khi bấm <strong>Xác nhận &amp; Điều chỉnh</strong>, hệ thống tự cập nhật chỉ số công tơ, tính lại hóa đơn và hoàn tiền thừa vào Ví Cư Dân nếu đã thu tiền.
                    </p>
                  </div>
                  <input
                    aria-label="Ghi chú xử lý khiếu nại"
                    value={disputeNotes[ticket.disputeId] || ''}
                    onChange={(event) => setDisputeNotes((current) => ({ ...current, [ticket.disputeId]: event.target.value }))}
                    onClick={(event) => event.stopPropagation()}
                    placeholder="Ghi chú xử lý"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-purple-500 focus:outline-none"
                  />
                  {disputeActionError && <p role="alert" className="text-rose-600">{disputeActionError}</p>}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busyDisputeId !== null}
                      onClick={(event) => { event.stopPropagation(); handleResolveDispute(ticket, 'RESOLVED'); }}
                      className="rounded-xl bg-purple-600 px-3 py-2 font-bold text-white hover:bg-purple-700 disabled:opacity-50 cursor-pointer"
                    >
                      {busyDisputeId === ticket.disputeId ? 'Đang lưu…' : 'Xác nhận & Điều chỉnh'}
                    </button>
                    <button
                      type="button"
                      disabled={busyDisputeId !== null}
                      onClick={(event) => { event.stopPropagation(); handleResolveDispute(ticket, 'REJECTED'); }}
                      className="rounded-xl border border-slate-300 px-3 py-2 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                    >
                      Từ chối
                    </button>
                  </div>
                </>
              ) : (
                <div className="space-y-2">
                  <p className="text-sm font-semibold text-slate-600">
                    Khiếu nại này đã được {ticket.status === 'REJECTED' ? 'từ chối' : 'xử lý'}.
                  </p>
                  {ticket.status === 'RESOLVED' && (ticket.adjustedReading != null || Number(ticket.refundAmount) > 0) && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 space-y-1">
                      {ticket.adjustedReading != null && (
                        <div className="flex items-center justify-between">
                          <span>Chỉ số sau điều chỉnh:</span>
                          <strong className="font-mono">{Number(ticket.adjustedReading)}</strong>
                        </div>
                      )}
                      {Number(ticket.refundAmount) > 0 && (
                        <div className="flex items-center justify-between">
                          <span>Hoàn tiền vào Ví Cư Dân:</span>
                          <strong className="font-mono text-emerald-700">
                            +{Number(ticket.refundAmount).toLocaleString('vi-VN')} đ
                            {ticket.refundReference ? ` (${ticket.refundReference})` : ''}
                          </strong>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="space-y-2.5">
                <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  Thông tin điều phối &amp; chi phí
                </div>
                {ticket.resolvedTechnician ? (
                  <div className="space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 flex items-center gap-1.5">
                        <UserCheck className="w-3.5 h-3.5 text-purple-600" />
                        <span>Thợ phụ trách:</span>
                      </span>
                      <strong className="text-slate-900">{ticket.resolvedTechnician}</strong>
                    </div>
                    {ticket.resolvedTechPhone && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500">Liên hệ / Ghi chú:</span>
                        <a
                          href={`tel:${ticket.resolvedTechPhone}`}
                          onClick={(e) => e.stopPropagation()}
                          className="text-indigo-600 hover:underline font-semibold inline-flex items-center gap-1"
                        >
                          <Phone className="w-3 h-3" />
                          <span>{ticket.resolvedTechPhone}</span>
                        </a>
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      <span className="text-slate-500">Chi phí sửa chữa:</span>
                      <strong className="font-mono text-slate-900">
                        {Number(ticket.cost || 0).toLocaleString('vi-VN')} đ
                      </strong>
                    </div>
                    {Number(ticket.cost || 0) > 0 && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500">Bên chịu chi phí:</span>
                        <span className="font-semibold text-slate-700">
                          {ticket.costBearer === 'TENANT' ? 'Khách thuê chịu phí' : 'Chủ trọ bảo hành'}
                        </span>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-slate-500 italic py-1">Chưa phân công thợ kỹ thuật cho phiếu này.</p>
                )}

                {ticket.blocksRental && (
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-semibold">
                    Phiếu bảo trì phòng trống: Hoàn tất phiếu sẽ tự động mở lại phòng về Trống.
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); openAssignModal(ticket); }}
                  className="w-full sm:w-auto px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  <span>Điều phối thợ &amp; Cập nhật tiến độ</span>
                </button>
              </div>
            </>
          )
        }
      />

      <MaintenanceRequestModal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        onSubmit={handleCreateTicket}
        newTicket={newTicket}
        setNewTicket={setNewTicket}
        categories={CATEGORIES}
      />

      <Modal isOpen={!!assignModal} onClose={() => setAssignModal(null)} maxWidth="max-w-md">
        {assignModal && (
          <div>
            <h2 className="text-base font-bold text-slate-900 mb-3 flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-purple-600" />
              <span>Điều Phối Thợ Sửa Chữa Phòng {assignModal.resolvedRoom || assignModal.room}</span>
            </h2>

            <form onSubmit={handleSaveStaffAssignment} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Trạng thái xử lý sự cố *</label>
                <select
                  value={staffForm.status}
                  onChange={(e) => setStaffForm({ ...staffForm, status: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-bold"
                >
                  <option value="PENDING">🟡 Chờ tiếp nhận</option>
                  <option value="IN_PROGRESS">🟣 Đang xử lý / Đã phân công thợ</option>
                  <option value="RESOLVED">🟢 Đã hoàn tất &amp; Nghiệm thu xong</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Họ tên thợ kỹ thuật *</label>
                <input
                  type="text"
                  required
                  value={staffForm.technicianName}
                  onChange={(e) => setStaffForm({ ...staffForm, technicianName: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-bold"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Số điện thoại liên hệ thợ *</label>
                <input
                  type="tel"
                  required
                  value={staffForm.technicianPhone}
                  onChange={(e) => setStaffForm({ ...staffForm, technicianPhone: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Chi phí sửa chữa (VNĐ)</label>
                  <input
                    type="number"
                    value={staffForm.cost}
                    onChange={(e) => setStaffForm({ ...staffForm, cost: Number(e.target.value) })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Bên chịu chi phí</label>
                  <select
                    value={staffForm.costBearer}
                    onChange={(e) => setStaffForm({ ...staffForm, costBearer: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-bold"
                  >
                    <option value="LANDLORD">Chủ trọ chịu (Bảo hành)</option>
                    <option value="TENANT">Khách thuê tự chịu</option>
                  </select>
                </div>
              </div>

              {staffForm.costBearer === 'TENANT' && (
                <div className="pt-1">
                  <label className="flex items-center gap-2 cursor-pointer p-2.5 bg-purple-50/70 border border-purple-200 rounded-xl text-purple-900 font-semibold">
                    <input
                      type="checkbox"
                      checked={staffForm.addToInvoice}
                      onChange={(e) => setStaffForm({ ...staffForm, addToInvoice: e.target.checked })}
                      className="rounded text-purple-600 focus:ring-purple-500"
                    />
                    <span>Tự động tính chi phí này vào hóa đơn tháng tiếp theo của phòng</span>
                  </label>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setAssignModal(null)}
                  className="px-4 py-2 font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 font-bold bg-purple-600 hover:bg-purple-700 text-white rounded-xl shadow-md cursor-pointer"
                >
                  Cập Nhật Tiến Độ &amp; Phân Công
                </button>
              </div>
            </form>
          </div>
        )}
      </Modal>

      <MaintenancePhotoPreview photo={selectedPhoto} onClose={() => setSelectedPhoto(null)} />
    </div>
  );
}
