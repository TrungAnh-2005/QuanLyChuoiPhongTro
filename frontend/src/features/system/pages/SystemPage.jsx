import { useMemo, useState } from 'react';
import {
  Cpu,
  RefreshCw,
  Search,
  Download,
  CheckCircle2,
  AlertTriangle,
  Activity,
  FileText,
  Filter,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import { useData } from '../../../shared/data/RentalDataContext';

const PAGE_SIZE = 15;

function escapeCsvCell(value) {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

export default function AdminSystemPage() {
  const { microservices = [], auditLogs = [], refreshData, loading } = useData();
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('ALL');
  const [page, setPage] = useState(1);

  const upCount = microservices.filter(service => service.status === 'UP').length;
  const downCount = microservices.length - upCount;

  const uniqueActions = useMemo(() => {
    const set = new Set();
    auditLogs.forEach(log => {
      if (log?.action) set.add(log.action);
    });
    return Array.from(set).sort();
  }, [auditLogs]);

  const filteredLogs = useMemo(() => {
    const query = search.trim().toLowerCase();
    return auditLogs.filter(log => {
      if (actionFilter !== 'ALL' && log.action !== actionFilter) return false;
      if (!query) return true;
      return [log.timestamp, log.username, log.action, log.target, log.details]
        .some(field => String(field ?? '').toLowerCase().includes(query));
    });
  }, [auditLogs, search, actionFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedLogs = filteredLogs.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const handleExportCsv = () => {
    const headers = ['ID', 'Thời gian', 'Tài khoản', 'Thao tác', 'Đối tượng', 'Chi tiết'];
    const rows = filteredLogs.map(log => [
      log.id,
      log.timestamp,
      log.username,
      log.action,
      log.target,
      log.details
    ].map(escapeCsvCell).join(','));
    const csv = `\uFEFF${headers.join(',')}\n${rows.join('\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 page-enter">
      {/* Header Banner */}
      <div className="bento-card p-6 sm:p-7 bg-white border border-slate-200/90 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="status-pill status-pill-indigo">
              <Cpu className="w-3 h-3 text-indigo-600" />
              <span>Giám Sát Hạ Tầng & Audit Logs</span>
            </span>
            <span className={`status-pill ${downCount > 0 ? 'bg-rose-50 text-rose-700 border border-rose-200' : 'status-pill-success'}`}>
              <span className={downCount > 0 ? 'w-2 h-2 rounded-full bg-rose-500' : 'pulse-dot-green shrink-0'} />
              <span>{downCount > 0 ? `${downCount} dịch vụ gián đoạn` : 'Tất cả dịch vụ ổn định'}</span>
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
            Giám Sát Hệ Thống & Nhật Ký Hoạt Động
          </h1>
          <p className="text-xs sm:text-sm text-slate-500">
            Theo dõi trạng thái đăng ký Microservices trên Eureka Registry và tra cứu lịch sử thao tác quản trị toàn nền tảng.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap shrink-0">
          <button
            type="button"
            disabled={loading}
            onClick={refreshData}
            className="btn-press inline-flex items-center gap-2 px-4 py-2.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-bold rounded-2xl shadow-xs cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? 'Đang tải...' : 'Làm mới'}</span>
          </button>
          <button
            type="button"
            disabled={filteredLogs.length === 0}
            onClick={handleExportCsv}
            className="btn-press inline-flex items-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-2xl shadow-md shadow-indigo-600/20 cursor-pointer disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            <span>Xuất Audit Logs (CSV)</span>
          </button>
        </div>
      </div>

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bento-card p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Tổng Microservices</span>
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Activity className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-slate-900">{microservices.length}</div>
          <div className="text-[11px] text-slate-400">Đăng ký trên Eureka Server</div>
        </div>

        <div className="bento-card p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Đang Hoạt Động (UP)</span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-emerald-600">{upCount}</div>
          <div className="text-[11px] text-slate-400">Sẵn sàng nhận lưu lượng</div>
        </div>

        <div className="bento-card p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Gián Đoạn / DOWN</span>
            <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <div className={`text-2xl font-black ${downCount > 0 ? 'text-rose-600' : 'text-slate-900'}`}>{downCount}</div>
          <div className="text-[11px] text-slate-400">{downCount > 0 ? 'Cần kiểm tra container/service' : 'Không có sự cố'}</div>
        </div>

        <div className="bento-card p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Tổng Nhật Ký Hệ Thống</span>
            <div className="w-9 h-9 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
              <FileText className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-slate-900">{auditLogs.length}</div>
          <div className="text-[11px] text-slate-400">Đang hiển thị {filteredLogs.length} kết quả</div>
        </div>
      </div>

      {/* Microservices Grid */}
      <section className="bento-card p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">Microservices trong Eureka Registry</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Trạng thái đồng bộ trực tiếp từ Discovery Server (chưa thu thập chỉ số CPU/RAM chi tiết).
            </p>
          </div>
          <span className="text-xs font-bold text-indigo-600 bg-indigo-50 px-3 py-1 rounded-full border border-indigo-100">
            {upCount}/{microservices.length} trực tuyến
          </span>
        </div>

        {microservices.length === 0 ? (
          <div className="text-center py-8 text-xs text-slate-400">Chưa có dữ liệu từ Eureka Registry.</div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {microservices.map(service => {
              const isUp = service.status === 'UP';
              return (
                <div
                  key={service.id || service.name}
                  className={`p-4 rounded-2xl border transition-all flex items-center justify-between gap-3 ${
                    isUp
                      ? 'bg-slate-50/70 border-slate-200/80 hover:border-emerald-300'
                      : 'bg-rose-50/60 border-rose-200'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-bold text-xs text-slate-900 truncate">{service.name}</div>
                    <div className="text-[11px] text-slate-400 font-mono truncate mt-0.5">{service.id || 'registry-instance'}</div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-black shrink-0 ${
                      isUp
                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                        : 'bg-rose-100 text-rose-800 border border-rose-200'
                    }`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${isUp ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                    {service.status}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Audit Logs Table with Search, Action Filter & Pagination */}
      <section className="bento-card p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">Nhật Ký Thao Tác Hệ Thống (Audit Logs)</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Lưu vết các hành động quản trị, phê duyệt, xóa cơ sở và thay đổi cấu hình.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={event => { setSearch(event.target.value); setPage(1); }}
                placeholder="Tìm tài khoản, đối tượng, chi tiết..."
                className="pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:bg-white focus:border-indigo-500 w-60"
              />
            </div>

            <div className="relative flex items-center">
              <Filter className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
              <select
                value={actionFilter}
                onChange={event => { setActionFilter(event.target.value); setPage(1); }}
                className="pl-8 pr-7 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:bg-white focus:border-indigo-500 cursor-pointer"
              >
                <option value="ALL">Tất cả thao tác ({auditLogs.length})</option>
                {uniqueActions.map(action => (
                  <option key={action} value={action}>{action}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 uppercase text-[10px] tracking-wider">
                <th className="py-3 px-3">Thời gian</th>
                <th className="py-3 px-3">Tài khoản</th>
                <th className="py-3 px-3">Thao tác</th>
                <th className="py-3 px-3">Đối tượng</th>
                <th className="py-3 px-3">Chi tiết</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pagedLogs.map(log => (
                <tr key={log.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-3 px-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">{log.timestamp || '—'}</td>
                  <td className="py-3 px-3 font-bold text-slate-800 whitespace-nowrap">{log.username || 'system'}</td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-100 font-bold text-[10px]">
                      {log.action || 'UNKNOWN'}
                    </span>
                  </td>
                  <td className="py-3 px-3 font-semibold text-slate-700">{log.target || '—'}</td>
                  <td className="py-3 px-3 text-slate-600 max-w-md break-words">{log.details || '—'}</td>
                </tr>
              ))}
              {pagedLogs.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-400">
                    Không tìm thấy nhật ký hệ thống nào phù hợp với bộ lọc.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between pt-3 border-t border-slate-100 text-xs text-slate-500">
            <span>
              Trang <strong>{safePage}</strong> / {totalPages} ({filteredLogs.length} bản ghi)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage(p => Math.max(1, p - 1))}
                className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                aria-label="Trang trước"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                aria-label="Trang sau"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
