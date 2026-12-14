import { useState, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Plus, UserCheck, Phone, AlertTriangle } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { useData } from '../../../shared/data/RentalDataContext';
import MaintenancePhotoPreview from '../../../components/maintenance/MaintenancePhotoPreview';
import MaintenanceRequestModal from '../../../components/maintenance/MaintenanceRequestModal';
import MeterDisputeModal from '../../../components/meters/MeterDisputeModal';
import MaintenanceRequestList from '../../../components/maintenance/MaintenanceRequestList';
import { useTenantResidency } from '../../tenants/useTenantResidency';
import { MAINTENANCE_CATEGORIES as CATEGORIES } from '../maintenance.categories.js';
import { buildMaintenanceItems } from '../maintenance.queue.js';

const sameId = (left, right) => left != null && right != null && String(left) === String(right);

export default function UserMaintenancePage() {
  const { user } = useAuth();
  const { tickets = [], meterDisputes = [], boardingHouses = [], rooms = [], readings = [], tenants = [], createTicket, submitMeterDispute } = useData();
  const { currentTenant, activeContracts, rentedRooms, hasActiveRental } = useTenantResidency();

  const location = useLocation();
  const navigate = useNavigate();
  const dispute = location.state?.meterDispute;
  const disputeRoom = rentedRooms.find((room) => sameId(room.id, dispute?.roomId));

  const getSystemReading = (type) =>
    disputeRoom
      ? readings
          .filter((r) => sameId(r.roomId, disputeRoom.id) && r.meterType === type && r.readingDate?.slice(0, 7) === dispute.recordedPeriod)
          .sort((a, b) => b.readingDate.localeCompare(a.readingDate) || b.id - a.id)[0]?.newReading
      : undefined;

  const activeRoomNumbers = useMemo(() => rentedRooms.map((r) => r.number).filter(Boolean), [rentedRooms]);

  const [showModal, setShowModal] = useState(false);
  const [selectedPhoto, setSelectedPhoto] = useState(null);
  const [notice, setNotice] = useState('');
  const [newTicket, setNewTicket] = useState({
    room: activeRoomNumbers[0] || 'Khu vực chung',
    category: '',
    issue: '',
    tenant: user?.fullName || currentTenant?.fullName || 'Khách thuê',
    priority: 'MEDIUM',
    imageUrl: '',
  });

  const unifiedRequests = useMemo(() => {
    const activeRoomIds = new Set(activeContracts.map((c) => c.roomId).filter((v) => v != null).map(String));
    const roomNumSet = new Set(activeRoomNumbers);
    const isOwn = (item) =>
      (currentTenant?.id != null && sameId(item.tenantId, currentTenant.id)) ||
      (item.roomId != null && activeRoomIds.has(String(item.roomId))) ||
      (item.room && roomNumSet.has(item.room));

    return buildMaintenanceItems({
      tickets: tickets.filter(isOwn),
      meterDisputes: meterDisputes.filter(isOwn),
      rooms,
      boardingHouses,
      tenants,
      defaultReporter: currentTenant?.fullName || user?.fullName || 'Khách thuê',
    });
  }, [tickets, meterDisputes, activeContracts, activeRoomNumbers, currentTenant, rooms, boardingHouses, tenants, user]);

  const handleOpenCreateModal = () => {
    if (!hasActiveRental || activeRoomNumbers.length === 0) {
      setNotice('Bạn hiện chưa có hợp đồng thuê phòng nào đang hiệu lực để gửi yêu cầu báo hỏng thiết bị.');
      return;
    }
    setNotice('');
    setNewTicket((prev) => ({
      ...prev,
      room: activeRoomNumbers.includes(prev.room) ? prev.room : activeRoomNumbers[0],
      tenant: user?.fullName || currentTenant?.fullName || 'Khách thuê',
    }));
    setShowModal(true);
  };

  const handleCreateTicket = async (e) => {
    try {
      e.preventDefault();
      if (!newTicket.issue.trim() || !newTicket.category) return;
      const targetRoomName = newTicket.room || activeRoomNumbers[0] || 'Khu vực chung';
      const isCommonArea = targetRoomName === 'Khu vực chung';
      const targetRoomObj = isCommonArea
        ? rentedRooms[0]
        : (rentedRooms.find((r) => r.number === targetRoomName) || rooms.find((r) => r.number === targetRoomName));
      await createTicket({
        ...newTicket,
        room: isCommonArea ? (rentedRooms[0]?.number || 'Khu vực chung') : targetRoomName,
        roomId: targetRoomObj?.id,
        tenantId: currentTenant?.id,
        houseCode: targetRoomObj?.houseCode || null,
        title: isCommonArea ? `[Khu vực chung] ${newTicket.issue.trim().slice(0, 120)}` : newTicket.issue.trim(),
        tenant: user?.fullName || currentTenant?.fullName || 'Khách thuê',
        status: 'PENDING',
      });
      setShowModal(false);
      setNewTicket({
        room: activeRoomNumbers[0] || 'Khu vực chung',
        category: '',
        issue: '',
        tenant: user?.fullName || currentTenant?.fullName || 'Khách thuê',
        priority: 'MEDIUM',
        imageUrl: '',
      });
    } catch (error) {
      window.dispatchEvent(new CustomEvent('rental:api-error', { detail: error.message }));
      return { success: false, error: error.message };
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Bảo trì &amp; Sự cố</h1>
          <p className="text-slate-500 text-sm mt-1 font-medium">
            Gửi báo hỏng, theo dõi tiến độ xử lý và phản hồi khiếu nại chỉ số điện nước.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenCreateModal}
          className="flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white text-sm font-bold rounded-xl shadow-md shadow-purple-600/25 transition-all btn-press cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Tạo Khiếu Nại / Báo Hỏng</span>
        </button>
      </div>

      {notice && (
        <div role="alert" className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <MaintenanceRequestList
        items={unifiedRequests}
        variant="tenant"
        searchPlaceholder="Tìm mã phiếu, phòng, nội dung..."
        emptyTitle={unifiedRequests.length === 0 ? 'Chưa có yêu cầu báo hỏng hay khiếu nại nào' : 'Không tìm thấy yêu cầu phù hợp'}
        emptyDescription={
          unifiedRequests.length === 0
            ? 'Trang thiết bị phòng đang hoạt động bình thường. Nếu phát sinh sự cố điện, nước hoặc nội thất, bạn có thể tạo phiếu mới ngay.'
            : 'Hãy thử thay đổi bộ lọc trạng thái hoặc từ khóa tìm kiếm.'
        }
        onSelectPhoto={setSelectedPhoto}
        renderRightPanel={(item) => (
          <div className="space-y-2.5">
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Tiến độ &amp; phản hồi từ quản lý
            </div>

            {item.sourceType === 'METER_DISPUTE' ? (
              <div className="space-y-2">
                {item.status === 'RESOLVED' && (item.adjustedReading != null || Number(item.refundAmount) > 0) && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 space-y-1">
                    {item.adjustedReading != null && (
                      <div className="flex items-center justify-between">
                        <span>Chỉ số sau điều chỉnh:</span>
                        <strong className="font-mono">{Number(item.adjustedReading)}</strong>
                      </div>
                    )}
                    {Number(item.refundAmount) > 0 && (
                      <div className="flex items-center justify-between">
                        <span>Hoàn vào Ví Cư Dân:</span>
                        <strong className="font-mono text-emerald-700">
                          +{Number(item.refundAmount).toLocaleString('vi-VN')} đ
                          {item.refundReference ? ` (${item.refundReference})` : ''}
                        </strong>
                      </div>
                    )}
                  </div>
                )}
                {item.resolutionNotes ? (
                  <p className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-slate-700">
                    <span className="font-bold text-slate-900">Phản hồi từ quản lý: </span>
                    {item.resolutionNotes}
                  </p>
                ) : (
                  <p className="text-slate-500 italic">
                    {item.status === 'PENDING'
                      ? 'Ban Quản Lý đang tiếp nhận và đối soát chỉ số công tơ của bạn.'
                      : 'Khiếu nại đã được xử lý và chưa có ghi chú bổ sung.'}
                  </p>
                )}
              </div>
            ) : item.resolvedTechnician ? (
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-purple-600" />
                    <span>Thợ phụ trách:</span>
                  </span>
                  <strong className="text-slate-900">{item.resolvedTechnician}</strong>
                </div>
                {item.resolvedTechPhone && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">Liên hệ:</span>
                    <a
                      href={`tel:${item.resolvedTechPhone}`}
                      onClick={(e) => e.stopPropagation()}
                      className="text-indigo-600 hover:underline font-semibold inline-flex items-center gap-1"
                    >
                      <Phone className="w-3 h-3" />
                      <span>{item.resolvedTechPhone}</span>
                    </a>
                  </div>
                )}
                {Number(item.cost || 0) > 0 && (
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    <span className="text-slate-500">Chi phí sửa chữa:</span>
                    <strong className="font-mono text-slate-900">
                      {Number(item.cost).toLocaleString('vi-VN')} đ{' '}
                      <span className="font-sans font-normal text-slate-500">
                        ({item.costBearer === 'TENANT' ? 'Khách chịu phí' : 'Chủ trọ bảo hành'})
                      </span>
                    </strong>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-slate-500 italic">
                {item.status === 'RESOLVED' || item.status === 'COMPLETED'
                  ? 'Phiếu sửa chữa đã hoàn tất.'
                  : 'Chưa phân công thợ kỹ thuật cho phiếu này.'}
              </p>
            )}
          </div>
        )}
      />

      {disputeRoom && (
        <MeterDisputeModal
          isOpen
          roomNumber={disputeRoom.number}
          recordedPeriod={dispute.recordedPeriod}
          systemElec={getSystemReading('ELECTRICITY')}
          systemWater={getSystemReading('WATER')}
          onClose={() => navigate('/maintenance', { replace: true, state: null })}
          onSubmitDispute={(data) =>
            submitMeterDispute({
              ...data,
              roomId: disputeRoom.id,
              tenantId: currentTenant?.id,
              recordedPeriod: dispute.recordedPeriod,
            })
          }
        />
      )}

      <MaintenanceRequestModal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        onSubmit={handleCreateTicket}
        newTicket={newTicket}
        setNewTicket={setNewTicket}
        categories={CATEGORIES}
        rentedRooms={activeRoomNumbers}
      />

      <MaintenancePhotoPreview photo={selectedPhoto} onClose={() => setSelectedPhoto(null)} />
    </div>
  );
}
