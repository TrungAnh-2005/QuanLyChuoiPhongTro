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

export function buildAdminPlatformAnalytics({
  landlords = [],
  boardingHouses = [],
  rooms = [],
  invoices = [],
  saasInvoices = [],
  now = new Date(),
} = {}) {
  const isPaidPackage = pkg => {
    const code = String(pkg || '').toUpperCase();
    return Boolean(code) && !code.includes('TRIAL') && !code.includes('NONE') && !code.includes('FREE');
  };

  const paidLandlordsCount = landlords.filter(l => isPaidPackage(l.packageCode)).length;
  const trialConversionRate = landlords.length > 0
    ? Math.round((paidLandlordsCount / landlords.length) * 100)
    : 0;

  const todayIso = now.toISOString().slice(0, 10);
  const overdueSaasInvoices = saasInvoices.filter(inv => {
    if (inv.status === 'PAID') return false;
    if (inv.status === 'OVERDUE') return true;
    return Boolean(inv.dueDate && String(inv.dueDate).slice(0, 10) < todayIso);
  });
  const overdueSaasAmount = overdueSaasInvoices.reduce((sum, inv) => sum + (Number(inv.amount) || 0), 0);

  const topLandlords = landlords.map(landlord => {
    const username = (landlord.username || '').toLowerCase();
    const myHouses = boardingHouses.filter(h => {
      const manager = (h.managerUsername || h.createdBy || '').toLowerCase();
      return Boolean(username && manager === username);
    });
    const houseCodes = new Set(myHouses.map(h => h.code).filter(Boolean));
    const myRooms = rooms.filter(r => r.houseCode && houseCodes.has(r.houseCode));
    const occupiedRooms = myRooms.filter(r => r.status === 'OCCUPIED').length;
    const occupancyRate = myRooms.length > 0 ? Math.round((occupiedRooms / myRooms.length) * 100) : 0;
    const gmv = invoices
      .filter(inv => inv.status === 'PAID' && inv.houseCode && houseCodes.has(inv.houseCode))
      .reduce((sum, inv) => sum + (Number(inv.totalAmount ?? inv.total) || 0), 0);
    const saasPaid = saasInvoices
      .filter(inv => inv.status === 'PAID' && String(inv.landlordId) === String(landlord.id))
      .reduce((sum, inv) => sum + (Number(inv.amount) || 0), 0);

    return {
      id: landlord.id,
      fullName: landlord.fullName || landlord.username || `Chủ trọ #${landlord.id}`,
      username: landlord.username || '',
      packageCode: landlord.packageCode || 'TRIAL',
      status: landlord.status || 'ACTIVE',
      housesCount: myHouses.length,
      roomsCount: myRooms.length,
      occupiedRooms,
      occupancyRate,
      gmv,
      saasPaid,
    };
  }).sort((a, b) => (b.gmv - a.gmv) || (b.roomsCount - a.roomsCount)).slice(0, 10);

  return {
    paidLandlordsCount,
    trialConversionRate,
    overdueSaasCount: overdueSaasInvoices.length,
    overdueSaasAmount,
    topLandlords,
  };
}
