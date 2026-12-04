import { Fragment, useMemo, useState } from 'react';
import {
  Wrench,
  Camera,
  Search,
  ChevronRight,
  ChevronDown,
  Clock,
  CheckCircle2,
  MapPin,
  ImageOff
} from 'lucide-react';
import { getMaintenanceCategory } from '../../features/maintenance/maintenance.categories.js';
import { formatReportDate } from '../../features/maintenance/maintenance.queue.js';

function StatusBadge({ status, pendingLabel = 'Chờ tiếp nhận' }) {
  if (status === 'RESOLVED' || status === 'COMPLETED') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
        <CheckCircle2 className="w-3 h-3" />
        <span>Đã hoàn tất</span>
      </span>
    );
  }
  if (status === 'IN_PROGRESS') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-purple-50 text-purple-700 border border-purple-200 whitespace-nowrap">
        <Wrench className="w-3 h-3" />
        <span>Đang xử lý</span>
      </span>
    );
  }
  if (status === 'CANCELLED' || status === 'REJECTED') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap">
        <span>{status === 'CANCELLED' ? 'Đã hủy' : 'Từ chối'}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap">
      <Clock className="w-3 h-3" />
      <span>{pendingLabel}</span>
    </span>
  );
}

function PriorityBadge({ priority }) {
  if (priority === 'HIGH' || priority === 'URGENT') {
    return (
      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap">
        Khẩn cấp
      </span>
    );
  }
  if (priority === 'MEDIUM') {
    return (
      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 whitespace-nowrap">
        Bình thường
      </span>
    );
  }
  return (
    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap">
      Thấp
    </span>
  );
}

export default function MaintenanceRequestList({
  items = [],
  variant = 'staff',
  searchPlaceholder = 'Tìm số phòng, nội dung, mã phiếu...',
  emptyTitle = 'Chưa có yêu cầu báo hỏng hay sự cố nào',
  emptyDescription = 'Hiện không có yêu cầu nào khớp với bộ lọc hiện tại.',
  onSelectPhoto,
  renderRightPanel,
}) {
  const [selectedId, setSelectedId] = useState(null);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const isStaff = variant === 'staff';
  const pendingLabel = isStaff ? 'Chờ tiếp nhận' : 'Chờ xử lý';

  const statusCounts = useMemo(() => {
    const counts = { ALL: items.length, PENDING: 0, IN_PROGRESS: 0, RESOLVED: 0 };
    items.forEach((t) => {
      if (t.status === 'RESOLVED' || t.status === 'COMPLETED') counts.RESOLVED++;
      else if (t.status === 'IN_PROGRESS') counts.IN_PROGRESS++;
      else if (t.status === 'PENDING') counts.PENDING++;
    });
    return counts;
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((t) => {
      if (statusFilter === 'RESOLVED') {
        if (t.status !== 'RESOLVED' && t.status !== 'COMPLETED') return false;
      } else if (statusFilter !== 'ALL' && t.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return [
        t.resolvedRoom,
        t.resolvedHouseName,
        t.resolvedAddress,
        t.resolvedReporter,
        t.title,
        t.issue,
        t.ticketCode,
        t.recordedPeriod,
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(q));
    });
  }, [items, statusFilter, searchQuery]);

  return (
    <>
      <div className="bg-white border border-slate-200/80 rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-1.5 flex-wrap text-xs">
          {[
            { id: 'ALL', label: `Tất cả (${statusCounts.ALL})` },
            { id: 'PENDING', label: `${pendingLabel} (${statusCounts.PENDING})` },
            { id: 'IN_PROGRESS', label: `Đang xử lý (${statusCounts.IN_PROGRESS})` },
            { id: 'RESOLVED', label: `Đã hoàn tất (${statusCounts.RESOLVED})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-purple-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={searchPlaceholder}
            className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:bg-white focus:border-purple-500 font-medium"
          />
        </div>
      </div>

      <div className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden shadow-xs">
        {filteredItems.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-purple-50 text-purple-600 flex items-center justify-center border border-purple-200/60">
              <Wrench className="w-7 h-7" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-bold text-slate-800">{emptyTitle}</h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">{emptyDescription}</p>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 text-[11px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3.5">{isStaff ? 'Số phòng' : 'Phòng & Phân loại'}</th>
                  <th className="px-4 py-3.5">{isStaff ? 'Địa chỉ' : 'Nội dung'}</th>
                  <th className="px-4 py-3.5">{isStaff ? 'Người báo' : 'Ngày gửi'}</th>
                  <th className="px-4 py-3.5">{isStaff ? 'Ngày báo' : 'Mức độ'}</th>
                  <th className="px-4 py-3.5">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredItems.map((ticket) => {
                  const isSelected = selectedId === ticket.rowId;
                  const cat = getMaintenanceCategory(ticket.category, `${ticket.title || ''} ${ticket.issue || ''}`);
                  const CatIcon = cat.icon;
                  return (
                    <Fragment key={ticket.rowId}>
                      <tr
                        onClick={() => setSelectedId(isSelected ? null : ticket.rowId)}
                        aria-expanded={isSelected}
                        className={`cursor-pointer transition-colors ${isSelected ? 'bg-purple-50/70' : 'hover:bg-slate-50/90'}`}
                      >
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            {isSelected ? (
                              <ChevronDown className="w-4 h-4 text-purple-600 shrink-0" />
                            ) : (
                              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                            )}
                            <span className="font-extrabold text-purple-700 px-2 py-0.5 rounded-lg bg-purple-50 border border-purple-200">
                              {ticket.resolvedRoom}
                            </span>
                            <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-semibold ${cat.color}`}>
                              <CatIcon className="size-3" />
                              <span>{cat.shortLabel}</span>
                            </span>
                            {!isStaff && ticket.sourceType === 'METER_DISPUTE' && (
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                                Khiếu nại số
                              </span>
                            )}
                          </div>
                        </td>

                        {isStaff ? (
                          <>
                            <td className="px-4 py-3.5">
                              <div className="font-bold text-slate-800">{ticket.resolvedHouseName}</div>
                              {ticket.resolvedAddress && (
                                <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">{ticket.resolvedAddress}</div>
                              )}
                            </td>
                            <td className="px-4 py-3.5 font-semibold text-slate-800 whitespace-nowrap">
                              {ticket.resolvedReporter}
                            </td>
                            <td className="px-4 py-3.5 text-slate-600 font-mono text-[11px] whitespace-nowrap">
                              {formatReportDate(ticket.resolvedDate)}
                            </td>
                          </>
                        ) : (
                          <>
                            <td className="px-4 py-3.5 max-w-md">
                              <div className="font-semibold text-slate-800 line-clamp-1">
                                {ticket.sourceType === 'METER_DISPUTE' ? ticket.title : ticket.issue}
                              </div>
                              {ticket.sourceType === 'METER_DISPUTE' && (
                                <div className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">
                                  Hệ thống: {ticket.systemReading ?? '—'} • Phản ánh: {ticket.reportedReading ?? '—'}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-slate-600 font-mono text-[11px] whitespace-nowrap">
                              {formatReportDate(ticket.resolvedDate)}
                            </td>
                            <td className="px-4 py-3.5 whitespace-nowrap">
                              <PriorityBadge priority={ticket.priority} />
                            </td>
                          </>
                        )}

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <StatusBadge status={ticket.status} pendingLabel={pendingLabel} />
                        </td>
                      </tr>

                      {isSelected && (
                        <tr className="bg-slate-50/80">
                          <td colSpan={5} className="p-0 border-t border-purple-200/70">
                            <div className="p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs animate-in fade-in">
                              <div className="lg:col-span-7 space-y-3.5">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-mono font-bold text-slate-700 bg-white px-2.5 py-1 rounded-lg border border-slate-200">
                                    {ticket.ticketCode}
                                  </span>
                                  <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${cat.color}`}>
                                    <CatIcon className="w-3.5 h-3.5" />
                                    <span>{cat.shortLabel}</span>
                                  </span>
                                  <PriorityBadge priority={ticket.priority} />
                                </div>

                                <div>
                                  {ticket.title && ticket.title !== ticket.issue && (
                                    <h3 className="text-sm font-extrabold text-slate-900 mb-1.5">{ticket.title}</h3>
                                  )}
                                  {ticket.sourceType === 'METER_DISPUTE' && (
                                    <div className="mb-2 grid grid-cols-3 gap-2 rounded-xl border border-slate-200/80 bg-white p-3 text-center">
                                      <div>
                                        <div className="text-[10px] font-bold uppercase text-slate-500">Kỳ ghi nhận</div>
                                        <strong className="font-mono text-slate-900">{ticket.recordedPeriod || '—'}</strong>
                                      </div>
                                      <div>
                                        <div className="text-[10px] font-bold uppercase text-slate-500">Chỉ số hệ thống</div>
                                        <strong className="font-mono text-slate-900">{ticket.systemReading ?? '—'}</strong>
                                      </div>
                                      <div>
                                        <div className="text-[10px] font-bold uppercase text-slate-500">Chỉ số phản ánh</div>
                                        <strong className="font-mono text-amber-700">{ticket.reportedReading ?? '—'}</strong>
                                      </div>
                                    </div>
                                  )}
                                  <p className="text-sm text-slate-800 font-medium leading-relaxed bg-white border border-slate-200/80 rounded-xl p-3.5">
                                    {ticket.issue || ticket.description || 'Không có mô tả chi tiết.'}
                                  </p>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-white border border-slate-200/70 rounded-xl p-3">
                                  <div className="flex items-start gap-1.5">
                                    <MapPin className="w-3.5 h-3.5 text-purple-600 shrink-0 mt-0.5" />
                                    <div>
                                      <div className="font-bold text-slate-900">{ticket.resolvedHouseName}</div>
                                      {ticket.resolvedAddress && (
                                        <div className="text-[11px] text-slate-500">{ticket.resolvedAddress}</div>
                                      )}
                                    </div>
                                  </div>
                                  <div className="space-y-1 text-[11px]">
                                    <div>
                                      <span className="text-slate-500">Người báo: </span>
                                      <strong className="text-slate-900">{ticket.resolvedReporter}</strong>
                                    </div>
                                    <div>
                                      <span className="text-slate-500">Thời gian: </span>
                                      <span className="font-mono font-semibold text-slate-800">
                                        {formatReportDate(ticket.resolvedDate)}
                                      </span>
                                    </div>
                                    {ticket.resolvedAt && (
                                      <div>
                                        <span className="text-slate-500">Hoàn tất lúc: </span>
                                        <span className="font-mono font-semibold text-emerald-700">
                                          {formatReportDate(ticket.resolvedAt)}
                                        </span>
                                      </div>
                                    )}
                                  </div>
                                </div>

                                {ticket.imageUrl ? (
                                  <div className="flex items-center gap-3">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onSelectPhoto?.(ticket.imageUrl);
                                      }}
                                      className="group relative w-20 h-16 rounded-xl overflow-hidden border border-slate-200 bg-slate-100 hover:ring-2 hover:ring-purple-400 transition-all cursor-pointer shrink-0"
                                    >
                                      <img
                                        src={ticket.imageUrl}
                                        alt="Ảnh hiện trường"
                                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                                      />
                                      <div className="absolute inset-0 bg-black/25 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                                        <Camera className="w-4 h-4 text-white" />
                                      </div>
                                    </button>
                                    <span className="text-[11px] text-slate-500">
                                      Nhấp vào ảnh để phóng to bằng chứng đính kèm.
                                    </span>
                                  </div>
                                ) : (
                                  <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border border-dashed border-slate-200 text-slate-400 text-[11px]">
                                    <ImageOff className="w-3.5 h-3.5" />
                                    <span>Phiếu này không đính kèm hình ảnh.</span>
                                  </div>
                                )}
                              </div>

                              <div className="lg:col-span-5 flex flex-col justify-between gap-3.5 bg-white border border-slate-200 rounded-2xl p-4">
                                {renderRightPanel(ticket)}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
