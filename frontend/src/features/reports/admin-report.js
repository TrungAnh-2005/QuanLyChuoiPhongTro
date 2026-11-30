export function summarizeAdminReport(monthKeys, { invoices, saasInvoices }) {
  const totals = new Map(monthKeys.map(key => [key, { gmv: 0, saasRevenue: 0 }]));

  for (const invoice of invoices) {
    const month = totals.get(invoice.monthKey);
    if (month && invoice.status === 'PAID') month.gmv += Number(invoice.totalAmount) || 0;
  }
  for (const invoice of saasInvoices) {
    const month = totals.get(invoice.paidAt?.slice(0, 7));
    if (month && invoice.status === 'PAID') month.saasRevenue += Number(invoice.amount) || 0;
  }

  let totalGmv = 0;
  let totalSaasRevenue = 0;
  const chartData = Array.from(totals, ([key, { gmv, saasRevenue }]) => {
    totalGmv += gmv;
    totalSaasRevenue += saasRevenue;
    return {
      month: `${key.slice(5)}/${key.slice(0, 4)}`,
      revenue: saasRevenue / 1000000,
      profit: gmv / 1000000
    };
  });

  return { totalGmv, totalSaasRevenue, chartData };
}

export function getAdminReportPeriods(now = new Date()) {
  const year = now.getFullYear();
  const month = now.getMonth();
  const quarterStart = month - (month % 3);
  const months = (start, count) => Array.from({ length: count }, (_, index) => {
    const date = new Date(year, start + index, 1);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  });

  return [
    { id: '9_MONTHS', label: '9 tháng gần nhất', monthKeys: months(month - 8, 9) },
    { id: 'CURRENT_QUARTER', label: 'Quý này', monthKeys: months(quarterStart, 3) },
    { id: 'LAST_QUARTER', label: 'Quý trước', monthKeys: months(quarterStart - 3, 3) },
    { id: 'CURRENT_MONTH', label: 'Tháng này', monthKeys: months(month, 1) }
  ];
}
