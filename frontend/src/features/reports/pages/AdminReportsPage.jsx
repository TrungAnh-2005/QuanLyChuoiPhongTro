import { useMemo, useState } from 'react';
import { BarChart3, Download, FileSpreadsheet, TrendingUp, AlertCircle, Crown } from 'lucide-react';
import ReportPeriodFilter from '../../../components/reports/ReportPeriodFilter';
import RevenueReportChart from '../../../components/reports/RevenueReportChart';
import { useData } from '../../../shared/data/RentalDataContext';
import {
  buildAdminPlatformAnalytics,
  getAdminReportPeriods,
  summarizeAdminReport
} from '../admin-report.js';

const formatMoney = amount => `${Math.round(Number(amount) || 0).toLocaleString('vi-VN')} đ`;

export default function AdminReportsPage() {
  const {
    rooms = [],
    boardingHouses = [],
    landlords = [],
    saasInvoices = [],
    allInvoices = [],
    microservices = []
  } = useData();
  const [timeRange, setTimeRange] = useState('9_MONTHS');
  const periods = getAdminReportPeriods();
  const period = periods.find(option => option.id === timeRange) || periods[0];

  const { totalSaasRevenue, totalGmv, chartData } = summarizeAdminReport(period.monthKeys, {
    invoices: allInvoices,
    saasInvoices
  });

  const analytics = useMemo(
    () => buildAdminPlatformAnalytics({
      landlords,
      boardingHouses,
      rooms,
      invoices: allInvoices,
      saasInvoices
    }),
    [landlords, boardingHouses, rooms, allInvoices, saasInvoices]
  );

  const activeLandlords = landlords.filter(landlord => landlord.status === 'ACTIVE').length;
  const onlineServices = microservices.filter(service => service.status === 'UP').length;

  const metrics = [
    { label: 'Cước SaaS đã thu trong kỳ', value: formatMoney(totalSaasRevenue) },
    { label: 'GMV hóa đơn khách thuê trong kỳ', value: formatMoney(totalGmv) },
    { label: 'Chủ trọ đang hoạt động', value: activeLandlords, detail: `${rooms.length} phòng • ${boardingHouses.length} cơ sở` },
    {
      label: 'Dịch vụ trực tuyến hiện tại',
      value: microservices.length ? `${onlineServices}/${microservices.length}` : 'Chưa có dữ liệu',
      detail: 'Trạng thái từ Eureka'
    }
  ];

  const handleExportCsv = () => {
    const lines = [
      'Tháng,Cước SaaS đã thu (VNĐ),GMV hóa đơn khách thuê (VNĐ)',
      ...chartData.map(row => `${row.month},${Math.round(row.revenue * 1000000)},${Math.round(row.profit * 1000000)}`),
      '',
      'Top Chủ Trọ,Gói Cước,Số Cơ Sở,Tổng Phòng,Tỷ Lệ Lấp Đầy (%),GMV Đã Thu (VNĐ),Phí SaaS Đã Nộp (VNĐ)',
      ...analytics.topLandlords.map(item =>
        `"${item.fullName.replace(/"/g, '""')}",${item.packageCode},${item.housesCount},${item.roomsCount},${item.occupancyRate}%,${Math.round(item.gmv)},${Math.round(item.saasPaid)}`
      )
    ];
    const blob = new Blob([`\uFEFF${lines.join('\n')}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `bao-cao-toan-san-${timeRange.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 admin-report page-enter">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-black text-slate-900">
            <BarChart3 className="h-7 w-7 text-indigo-600 print:hidden" />
            Báo cáo toàn nền tảng SaaS
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Kỳ báo cáo từ {chartData[0]?.month} đến {chartData.at(-1)?.month}
          </p>
        </div>
        <div className="flex items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100 cursor-pointer"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Xuất CSV / Excel
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-700 cursor-pointer"
          >
            <Download className="h-4 w-4" />
            In / Lưu PDF
          </button>
        </div>
      </div>

      <div className="print:hidden">
        <ReportPeriodFilter value={timeRange} onChange={setTimeRange} options={periods} />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 print:grid-cols-2">
        {metrics.map(({ label, value, detail }) => (
          <div key={label} className="bento-card p-5">
            <div className="text-xs font-bold text-slate-500">{label}</div>
            <div className="mt-2 text-2xl font-black text-slate-900">{value}</div>
            {detail && <div className="mt-1 text-xs text-slate-500">{detail}</div>}
          </div>
        ))}
      </div>

      {/* Conversion & Overdue SaaS Strip */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bento-card p-5 flex items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-bold text-slate-500 flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-emerald-600" />
              <span>Tỷ lệ chuyển đổi gói trả phí (Trial → Paid)</span>
            </div>
            <div className="text-2xl font-black text-emerald-600">{analytics.trialConversionRate}%</div>
            <div className="text-xs text-slate-500">
              {analytics.paidLandlordsCount} / {landlords.length} chủ trọ đang dùng gói trả phí
            </div>
          </div>
          <div className="w-24 h-2.5 bg-slate-100 rounded-full overflow-hidden shrink-0">
            <div
              className="h-full bg-emerald-500 rounded-full transition-all"
              style={{ width: `${analytics.trialConversionRate}%` }}
            />
          </div>
        </div>

        <div className="bento-card p-5 flex items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-bold text-slate-500 flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 text-rose-600" />
              <span>Công nợ cước SaaS quá hạn</span>
            </div>
            <div className={`text-2xl font-black ${analytics.overdueSaasCount > 0 ? 'text-rose-600' : 'text-slate-900'}`}>
              {formatMoney(analytics.overdueSaasAmount)}
            </div>
            <div className="text-xs text-slate-500">
              {analytics.overdueSaasCount} hóa đơn SaaS quá hạn thanh toán
            </div>
          </div>
          <span className={`px-3 py-1 rounded-full text-xs font-bold ${
            analytics.overdueSaasCount > 0 ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'
          }`}>
            {analytics.overdueSaasCount > 0 ? 'Cần đôn đốc' : 'Sạch công nợ'}
          </span>
        </div>
      </div>

      <div className="print:hidden">
        <RevenueReportChart
          data={chartData}
          title="Doanh thu SaaS và GMV"
          description="Cước SaaS theo tháng thu tiền và GMV theo tháng lập hóa đơn khách thuê đã thanh toán"
          revenueLabel="Cước SaaS đã thu"
          comparisonLabel="GMV hóa đơn khách thuê"
        />
      </div>

      {/* Top Landlords / Chains Leaderboard */}
      <section className="bento-card p-6 space-y-4">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <Crown className="w-4 h-4 text-amber-500" />
              <span>Bảng Xếp Hạng Top Chủ Trọ & Chuỗi Cơ Sở</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Xếp hạng theo tổng GMV đã thu, quy mô phòng và tỷ lệ lấp đầy toàn hệ thống.
            </p>
          </div>
          <span className="text-xs font-bold text-slate-500">Top {analytics.topLandlords.length}</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 uppercase text-[10px] tracking-wider">
                <th className="py-2.5 px-3">#</th>
                <th className="py-2.5 px-3">Chủ trọ / Chuỗi</th>
                <th className="py-2.5 px-3">Gói SaaS</th>
                <th className="py-2.5 px-3 text-right">Cơ sở</th>
                <th className="py-2.5 px-3 text-right">Lấp đầy</th>
                <th className="py-2.5 px-3 text-right">GMV đã thu</th>
                <th className="py-2.5 px-3 text-right">Phí SaaS đã nộp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {analytics.topLandlords.map((item, idx) => (
                <tr key={item.id || item.username || idx} className="hover:bg-slate-50/80">
                  <td className="py-3 px-3 font-black text-slate-400">{idx + 1}</td>
                  <td className="py-3 px-3">
                    <div className="font-bold text-slate-900">{item.fullName}</div>
                    {item.username && <div className="text-[11px] text-slate-400 font-mono">@{item.username}</div>}
                  </td>
                  <td className="py-3 px-3">
                    <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-100 font-bold text-[10px]">
                      {item.packageCode}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-right font-semibold text-slate-700">{item.housesCount}</td>
                  <td className="py-3 px-3 text-right">
                    <span className="font-bold text-slate-900">{item.occupiedRooms}/{item.roomsCount}</span>
                    <span className="text-slate-400 ml-1">({item.occupancyRate}%)</span>
                  </td>
                  <td className="py-3 px-3 text-right font-bold text-emerald-700 font-mono">{formatMoney(item.gmv)}</td>
                  <td className="py-3 px-3 text-right font-bold text-indigo-700 font-mono">{formatMoney(item.saasPaid)}</td>
                </tr>
              ))}
              {analytics.topLandlords.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">Chưa có dữ liệu chủ trọ trên hệ thống.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <table className="hidden w-full border-collapse text-left text-sm print:table">
        <thead>
          <tr className="border-b">
            <th className="py-2">Tháng</th>
            <th>Cước SaaS đã thu</th>
            <th>GMV hóa đơn khách thuê</th>
          </tr>
        </thead>
        <tbody>
          {chartData.map(row => (
            <tr key={row.month} className="border-b">
              <td className="py-2">{row.month}</td>
              <td>{formatMoney(row.revenue * 1000000)}</td>
              <td>{formatMoney(row.profit * 1000000)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
