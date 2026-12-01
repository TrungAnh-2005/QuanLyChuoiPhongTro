import { useState } from 'react';
import { BarChart3, Download } from 'lucide-react';
import ReportPeriodFilter from '../../../components/reports/ReportPeriodFilter';
import RevenueReportChart from '../../../components/reports/RevenueReportChart';
import { useData } from '../../../shared/data/RentalDataContext';
import { getAdminReportPeriods, summarizeAdminReport } from '../admin-report.js';

const formatMoney = amount => `${amount.toLocaleString('vi-VN')} đ`;

export default function AdminReportsPage() {
  const { rooms = [], landlords = [], saasInvoices = [], allInvoices = [], microservices = [] } = useData();
  const [timeRange, setTimeRange] = useState('9_MONTHS');
  const periods = getAdminReportPeriods();
  const period = periods.find(option => option.id === timeRange);
  const { totalSaasRevenue, totalGmv, chartData } = summarizeAdminReport(period.monthKeys, {
    invoices: allInvoices,
    saasInvoices
  });
  const activeLandlords = landlords.filter(landlord => landlord.status === 'ACTIVE').length;
  const onlineServices = microservices.filter(service => service.status === 'UP').length;
  const metrics = [
    { label: 'Cước SaaS đã thu trong kỳ', value: formatMoney(totalSaasRevenue) },
    { label: 'GMV hóa đơn khách thuê trong kỳ', value: formatMoney(totalGmv) },
    { label: 'Chủ trọ đang hoạt động', value: activeLandlords, detail: `${rooms.length} phòng trên nền tảng` },
    {
      label: 'Dịch vụ trực tuyến hiện tại',
      value: microservices.length ? `${onlineServices}/${microservices.length}` : 'Chưa có dữ liệu',
      detail: 'Trạng thái từ Eureka'
    }
  ];

  return (
    <div className="space-y-6 admin-report">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
            <BarChart3 className="h-7 w-7 text-indigo-600 print:hidden" />
            Báo cáo toàn nền tảng SaaS
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Kỳ báo cáo từ {chartData[0].month} đến {chartData.at(-1).month}
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-700 print:hidden"
        >
          <Download className="h-4 w-4" />
          In / Lưu PDF
        </button>
      </div>

      <div className="print:hidden">
        <ReportPeriodFilter value={timeRange} onChange={setTimeRange} options={periods} />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 print:grid-cols-2">
        {metrics.map(({ label, value, detail }) => (
          <div key={label} className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="text-xs font-bold text-slate-500">{label}</div>
            <div className="mt-2 text-2xl font-black text-slate-900">{value}</div>
            {detail && <div className="mt-1 text-xs text-slate-500">{detail}</div>}
          </div>
        ))}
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
