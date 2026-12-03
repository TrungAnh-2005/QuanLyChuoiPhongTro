import { useRef, useState } from 'react';
import { useData } from '../../shared/data/RentalDataContext';
import { findRoommateSponsor, missingSponsorMessage } from '../../features/contracts/roommate.rules';
import { getMaintenanceCategory } from '../../features/maintenance/maintenance.categories.js';

const disputeStatuses = { PENDING: 'Chờ xử lý', RESOLVED: 'Đã xử lý', REJECTED: 'Từ chối' };

export default function WorkflowReviewPanel({ type, onOpenRentalRequests, houseCodes, tenantId, readOnly = false }) {
  const { roommateRequestsV2 = [], meterDisputes = [], rooms = [], contracts = [], roomMembers = [], loading, reviewRoommateRequest, resolveMeterDispute } = useData();
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notes, setNotes] = useState({});
  const roommates = type === 'roommates';
  const rows = roommates
    ? roommateRequestsV2.filter(row => row.status === 'PENDING')
    : meterDisputes.filter(row => readOnly
      ? tenantId != null && String(row.tenantId) === String(tenantId)
      : row.status === 'PENDING' && (!houseCodes || houseCodes.includes(row.houseCode)));
  const review = async (row, approved) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true); setError('');
    try {
      if (roommates) await reviewRoommateRequest(row.id, approved, notes[row.id] || '');
      else await resolveMeterDispute(row.id, approved ? 'RESOLVED' : 'REJECTED', notes[row.id] || '');
    } catch (failure) { setError(failure.message); }
    finally { inFlight.current = false; setBusy(false); }
  };
  return <section className="p-4 border rounded-xl bg-white space-y-3">
    <h2 className="font-bold">{roommates ? 'Duyệt yêu cầu ở ghép' : 'Khiếu nại chỉ số điện nước'}</h2>
    {roommates && onOpenRentalRequests && <p className="text-sm text-slate-600">Ở ghép là thêm người vào phòng đang thuê. Để duyệt đặt cọc, <button type="button" className="font-semibold text-violet-700 underline underline-offset-2" onClick={onOpenRentalRequests}>xem đơn thuê / đặt cọc</button>.</p>}
    {error && <p role="alert" className="text-red-600">{error}</p>}
    {!rows.length && <p className="text-sm text-slate-500">{readOnly ? 'Bạn chưa gửi khiếu nại chỉ số.' : 'Không có yêu cầu chờ xử lý.'}</p>}
    {rows.map(row => {
      const category = getMaintenanceCategory(row.meterType);
      const CategoryIcon = category.icon;
      return <article key={row.id} className={`space-y-2 rounded-xl border border-l-4 p-3 ${category.border}`}>
      {!roommates && <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-bold ${category.color}`}><CategoryIcon className="size-3.5" />{category.shortLabel}</span>
        <span className="text-xs font-medium text-slate-600">{disputeStatuses[row.status]}</span>
      </div>}
      <p>Phòng {row.roomNumber || rooms.find(room => room.id === row.roomId)?.number || row.roomId}{(row.fullName || row.tenantName) && ` · ${row.fullName || row.tenantName}`}</p>
      {!roommates && <p className="text-sm text-slate-600">{row.recordedPeriod} · Chỉ số hệ thống: {row.systemReading ?? '—'} · Chỉ số phản ánh: {row.reportedReading}</p>}
      <p className="text-sm">{row.note}</p>
      {!roommates && row.imageUrl && <img src={row.imageUrl} alt="Ảnh đồng hồ đính kèm" className="max-h-40 rounded-lg object-contain" />}
      {readOnly && row.resolutionNotes && <p className="text-sm text-slate-600">Phản hồi từ quản lý: {row.resolutionNotes}</p>}
      {roommates && !loading && !findRoommateSponsor(contracts, roomMembers, row) && <p className="text-sm text-amber-800" role="note">{missingSponsorMessage}</p>}
      {!readOnly && <>
      <input aria-label="Ghi chú xử lý" className="border rounded px-3 py-2" value={notes[row.id] || ''} onChange={event => setNotes(current => ({ ...current, [row.id]: event.target.value }))} placeholder="Ghi chú xử lý" />
      <div className="flex gap-2">
        <button type="button" disabled={busy || loading || (roommates && !findRoommateSponsor(contracts, roomMembers, row))} className="border rounded-lg px-3 py-2 bg-violet-600 text-white disabled:opacity-50 disabled:cursor-not-allowed" onClick={() => review(row, true)}>{roommates ? 'Duyệt ở ghép' : 'Đã xử lý'}</button>
        <button type="button" disabled={busy || loading} className="border rounded-lg px-3 py-2 disabled:opacity-50" onClick={() => review(row, false)}>Từ chối</button>
      </div>
      </>}
    </article>;
    })}
  </section>;
}
