import { useState, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Wrench,
  Plus,
  Camera,
  UserCheck,
  Phone
} from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { useData } from '../../../shared/data/RentalDataContext';
import MaintenancePhotoPreview from '../../../components/maintenance/MaintenancePhotoPreview';
import MaintenanceRequestModal from '../../../components/maintenance/MaintenanceRequestModal';
import MeterDisputeModal from '../../../components/meters/MeterDisputeModal';
import WorkflowReviewPanel from '../../../components/contracts/WorkflowReviewPanel';
import { useTenantResidency } from '../../tenants/useTenantResidency';
import { MAINTENANCE_CATEGORIES as CATEGORIES, getMaintenanceCategory } from '../maintenance.categories.js';

export default function UserMaintenancePage() {
  const { user, tenantRooms } = useAuth();
  const { tickets, createTicket, tenants, rooms = [], readings = [], submitMeterDispute } = useData();
  const { currentTenant: linkedTenant, rentedRooms } = useTenantResidency();
  const location = useLocation();
  const navigate = useNavigate();
  const dispute = location.state?.meterDispute;
  const disputeRoom = rentedRooms.find(room => String(room.id) === String(dispute?.roomId));
  const getSystemReading = type => disputeRoom
    ? readings.filter(reading => String(reading.roomId) === String(disputeRoom.id)
      && reading.meterType === type && reading.readingDate?.slice(0, 7) === dispute.recordedPeriod)
      .sort((a, b) => b.readingDate.localeCompare(a.readingDate) || b.id - a.id)[0]?.newReading
    : undefined;

  const isTenantNew = user?.username === 'tenant_new' || user?.fullName?.includes('Nam');
  const userRoom = !isTenantNew
    ? (user?.room !== undefined && user?.room !== null
        ? user.room
        : (tenantRooms?.[user?.username] || tenantRooms?.[user?.fullName] || null))
    : null;

  // Lấy toàn bộ các phòng mà khách thuê này đang thuê
  const currentTenant = (tenants || []).find((t) => {
    if (!user) return false;
    const userName = (user.fullName || '').toLowerCase();
    const tName = (t.fullName || '').toLowerCase();
    return userName.includes(tName) || tName.includes(userName.split(' ')[0]);
  });

  const myRentedRooms = !isTenantNew
    ? (currentTenant?.rooms && currentTenant.rooms.length > 0
        ? currentTenant.rooms
        : (currentTenant?.room ? [currentTenant.room] : (userRoom ? [userRoom] : [])))
    : [];

  const activeRentedRooms = (myRentedRooms || []).filter((r) => r && String(r).trim() && String(r).trim() !== 'null' && String(r).trim() !== 'undefined');

  const [showModal, setShowModal] = useState(false);
  const [selectedPhoto, setSelectedPhoto] = useState(null);

  const [newTicket, setNewTicket] = useState({
    room: myRentedRooms[0] || userRoom || 'Khu vực chung',
    category: '',
    issue: '',
    tenant: user?.fullName || 'Khách thuê',
    priority: 'MEDIUM',
    imageUrl: 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?w=600&auto=format&fit=crop'
  });

  const handleCreateTicket = async (e) => {
try {

    e.preventDefault();
    if (!newTicket.issue.trim() || !newTicket.category) return;
    const targetRoomName = newTicket.room || myRentedRooms[0] || 'Khu vực chung';
    const targetRoomObj = rentedRooms.find(r => r.number === targetRoomName)
      || rooms.find(r => r.number === targetRoomName);
    const resolvedHouseCode = targetRoomObj?.houseCode || null;

    await createTicket({
      room: targetRoomName,
      roomId: targetRoomObj?.id,
      tenantId: linkedTenant?.id,
      houseCode: resolvedHouseCode,
      category: newTicket.category,
      issue: newTicket.issue,
      tenant: user?.fullName || 'Khách thuê',
      priority: newTicket.priority,
      imageUrl: newTicket.imageUrl,
      status: 'PENDING'
    });
    setShowModal(false);
    setNewTicket({
      room: myRentedRooms[0] || userRoom || 'Khu vực chung',
      category: '',
      issue: '',
      tenant: user?.fullName || 'Khách thuê',
      priority: 'MEDIUM',
      imageUrl: 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?w=600&auto=format&fit=crop'
    });

} catch (error) { window.dispatchEvent(new CustomEvent("rental:api-error", {detail:error.message})); return {success:false,error:error.message}; }
};

  const displayedTickets = useMemo(() => {
    return (tickets || []).filter(
      (t) =>
        myRentedRooms.includes(t.room) ||
        (typeof t.room === 'string' && t.room.toLowerCase().includes('khu vực chung')) ||
        (t.tenant && t.tenant.toLowerCase().includes((user?.fullName || '').toLowerCase()))
    );
  }, [tickets, myRentedRooms, user]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Bảo trì &amp; Sự cố
          </h1>
          <p className="text-slate-500 text-sm mt-1 font-medium">
            Gửi báo hỏng và theo dõi phản hồi về chỉ số điện nước.
          </p>
        </div>

        <button
          onClick={() => {
            if (activeRentedRooms.length === 0) {
              alert(
                '⚠️ Bạn hiện chưa có hợp đồng thuê phòng nào đang hiệu lực!\n\nVui lòng đặt thuê phòng và ký hợp đồng trước khi gửi yêu cầu báo hỏng thiết bị.'
              );
              return;
            }
            setShowModal(true);
          }}
          className="flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white text-sm font-bold rounded-xl shadow-md shadow-purple-600/25 transition-all btn-press cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Tạo Khiếu Nại / Báo Hỏng</span>
        </button>
      </div>

      {/* Tickets List */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {displayedTickets.length === 0 ? (
          <div className="col-span-2 bg-white border border-slate-200/80 rounded-3xl p-10 text-center shadow-xs space-y-3">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-purple-50 text-purple-600 flex items-center justify-center border border-purple-200/60 shadow-xs">
              <Wrench className="w-7 h-7" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-bold text-slate-800">
                Chưa có yêu cầu báo hỏng hay sự cố nào
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                Trang thiết bị phòng đang hoạt động bình thường. Nếu phát sinh sự cố điện, nước hoặc nội thất, bạn có thể tạo phiếu mới ngay bên dưới.
              </p>
            </div>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => {
                  if (activeRentedRooms.length === 0) {
                    alert(
                      '⚠️ Bạn hiện chưa có hợp đồng thuê phòng nào đang hiệu lực!\n\nVui lòng đặt thuê phòng và ký hợp đồng trước khi gửi yêu cầu báo hỏng thiết bị.'
                    );
                    return;
                  }
                  setShowModal(true);
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white text-xs font-bold rounded-xl shadow-md shadow-purple-600/20 transition-all btn-press cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Tạo Báo Hỏng Thiết Bị Mới</span>
              </button>
            </div>
          </div>
        ) : (
          displayedTickets.map((ticket, idx) => {
            const cat = getMaintenanceCategory(ticket.category);
            const CatIcon = cat.icon;

            return (
              <div
                key={ticket.id}
                className={`bg-white border-2 ${cat.border} rounded-2xl p-5 card-interactive stagger-item stagger-${(idx % 4) + 1} flex flex-col justify-between shadow-xs`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-sm text-purple-700 px-2.5 py-1 rounded-lg bg-purple-50 border border-purple-200 shadow-2xs">
                        {ticket.room}
                      </span>
                      <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-bold border ${cat.color}`}>
                        <CatIcon className="w-3 h-3" />
                        <span>{cat.shortLabel}</span>
                      </span>
                    </div>

                    <div>
                      {ticket.priority === 'HIGH' && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 shadow-2xs">
                          Khẩn cấp
                        </span>
                      )}
                      {ticket.priority === 'MEDIUM' && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 shadow-2xs">
                          Bình thường
                        </span>
                      )}
                      {ticket.priority === 'LOW' && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700">
                          Thấp
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="text-xs text-slate-500 font-medium mt-1">
                    Người báo: <strong className="text-slate-800">{ticket.tenant}</strong> • {ticket.date}
                  </div>

                  <div className="mt-3 text-sm text-slate-800 font-semibold leading-relaxed">
                    {ticket.issue}
                  </div>

                  {/* Photo evidence preview */}
                  {ticket.imageUrl && (
                    <div className="mt-3 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedPhoto(ticket.imageUrl)}
                        className="group relative w-16 h-16 rounded-xl overflow-hidden border border-slate-200 bg-slate-100 hover:ring-2 hover:ring-purple-400 transition-all cursor-pointer"
                      >
                        <img
                          src={ticket.imageUrl}
                          alt="Ảnh hiện trường"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        />
                        <div className="absolute inset-0 bg-black/20 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                          <Camera className="w-4 h-4 text-white" />
                        </div>
                      </button>
                      <span className="text-[11px] text-slate-500 italic">
                        (Nhấp vào ảnh để xem bằng chứng hiện trường)
                      </span>
                    </div>
                  )}

                  {/* Assigned Technician Info */}
                  {ticket.technicianName && (
                    <div className="mt-3 p-2.5 bg-slate-50 rounded-xl border border-slate-200 text-xs space-y-1">
                      <div className="flex items-center justify-between font-bold text-slate-800">
                        <span className="flex items-center gap-1.5 text-purple-700">
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>Thợ phụ trách: {ticket.technicianName}</span>
                        </span>
                        <a href={`tel:${ticket.technicianPhone}`} className="text-indigo-600 hover:underline flex items-center gap-1">
                          <Phone className="w-3 h-3" />
                          <span>{ticket.technicianPhone}</span>
                        </a>
                      </div>
                      {ticket.cost > 0 && (
                        <div className="text-[11px] text-slate-600">
                          Chi phí sửa chữa: <strong className="text-slate-900">{Number(ticket.cost).toLocaleString('vi-VN')} đ</strong> ({ticket.costBearer === 'TENANT' ? 'Khách chịu phí' : 'Chủ trọ bảo hành'})
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-500 font-medium">Tiến độ:</span>
                    <span className={`px-2.5 py-1 text-xs font-bold rounded-lg ${
                      ticket.status === 'RESOLVED'
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : ticket.status === 'IN_PROGRESS'
                        ? 'bg-purple-50 text-purple-700 border border-purple-200'
                        : 'bg-amber-50 text-amber-700 border border-amber-200'
                    }`}>
                      {ticket.status === 'RESOLVED'
                        ? '🟢 Đã hoàn tất'
                        : ticket.status === 'IN_PROGRESS'
                        ? '🟣 Đang xử lý'
                        : '🟡 Chờ tiếp nhận'}
                    </span>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      <WorkflowReviewPanel type="disputes" readOnly tenantId={linkedTenant?.id} />
      {disputeRoom && <MeterDisputeModal
        isOpen
        roomNumber={disputeRoom.number}
        recordedPeriod={dispute.recordedPeriod}
        systemElec={getSystemReading('ELECTRICITY')}
        systemWater={getSystemReading('WATER')}
        onClose={() => navigate('/maintenance', { replace: true, state: null })}
        onSubmitDispute={data => submitMeterDispute({
          ...data, roomId: disputeRoom.id, tenantId: linkedTenant.id, recordedPeriod: dispute.recordedPeriod
        })}
      />}

      {/* Modal Tạo Phiếu Báo Hỏng Kèm Ảnh */}
      <MaintenanceRequestModal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        onSubmit={handleCreateTicket}
        newTicket={newTicket}
        setNewTicket={setNewTicket}
        categories={CATEGORIES}
        rentedRooms={myRentedRooms}
      />

      {/* Modal Xem Ảnh Phóng To */}
      <MaintenancePhotoPreview photo={selectedPhoto} onClose={() => setSelectedPhoto(null)} />
    </div>
  );
}
