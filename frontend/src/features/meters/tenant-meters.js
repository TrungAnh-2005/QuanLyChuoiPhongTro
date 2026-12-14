const sameId = (left, right) => left != null && right != null && String(left) === String(right);
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export function extractMonthKey(value) {
  if (!value) return null;
  if (Array.isArray(value) && value.length >= 2) {
    const year = Number(value[0]);
    const month = Number(value[1]);
    if (Number.isInteger(year) && Number.isInteger(month) && month >= 1 && month <= 12) {
      return `${year}-${String(month).padStart(2, '0')}`;
    }
    return null;
  }
  const text = String(value).trim();
  const isoMatch = text.match(/^(\d{4})-(\d{2})/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}`;
  return null;
}

export function formatMonthLabel(monthKey) {
  const match = String(monthKey || '').match(/^(\d{4})-(\d{2})$/);
  if (!match) return monthKey || '';
  return `Tháng ${match[2]}/${match[1]}`;
}

export function formatDisplayDate(value) {
  if (!value) return '—';
  if (Array.isArray(value) && value.length >= 3) {
    const [year, month, day] = value;
    return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`;
  }
  const text = String(value).trim();
  const isoMatch = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
  return text;
}

export function parseDateTime(value) {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (Array.isArray(value) && value.length >= 3) {
    const [year, month, day, hour = 0, minute = 0, second = 0] = value;
    const parsed = new Date(year, month - 1, day, hour, minute, second);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function formatDateTime(value) {
  const parsed = parseDateTime(value);
  if (!parsed) return '—';
  const dd = String(parsed.getDate()).padStart(2, '0');
  const mm = String(parsed.getMonth() + 1).padStart(2, '0');
  const yyyy = parsed.getFullYear();
  const hh = String(parsed.getHours()).padStart(2, '0');
  const min = String(parsed.getMinutes()).padStart(2, '0');
  return `${hh}:${min} ${dd}/${mm}/${yyyy}`;
}

function getInvoiceMonthKey(invoice) {
  if (!invoice) return null;
  if (invoice.monthKey) return extractMonthKey(invoice.monthKey);
  if (invoice.year != null && invoice.month != null) {
    const monthNum = Number(invoice.month);
    const yearNum = Number(invoice.year);
    if (Number.isInteger(yearNum) && Number.isInteger(monthNum) && monthNum >= 1 && monthNum <= 12) {
      return `${yearNum}-${String(monthNum).padStart(2, '0')}`;
    }
  }
  return null;
}

function pickLatestReading(current, candidate) {
  if (!current) return candidate;
  const currentId = Number(current.id ?? -1);
  const candidateId = Number(candidate.id ?? -1);
  if (Number.isFinite(currentId) && Number.isFinite(candidateId) && currentId !== candidateId) {
    return candidateId > currentId ? candidate : current;
  }
  const currentDate = String(current.createdAt || current.readingDate || '');
  const candidateDate = String(candidate.createdAt || candidate.readingDate || '');
  return candidateDate >= currentDate ? candidate : current;
}

function pickBestInvoice(invoices, roomId, monthKey) {
  const matches = (invoices || []).filter(
    invoice => sameId(invoice.roomId, roomId) && getInvoiceMonthKey(invoice) === monthKey
  );
  if (matches.length === 0) return null;
  const active = matches.filter(invoice => invoice.status !== 'CANCELLED');
  const pool = active.length > 0 ? active : matches;
  return [...pool].sort((a, b) => Number(b.id ?? 0) - Number(a.id ?? 0))[0];
}

function resolveReadingDeadline(reading) {
  const explicit = parseDateTime(reading?.autoConfirmAt);
  if (explicit) return explicit;
  const created = parseDateTime(reading?.createdAt);
  if (created) return new Date(created.getTime() + ONE_DAY_MS);
  const recorded = parseDateTime(reading?.readingDate);
  if (recorded) return new Date(recorded.getTime() + ONE_DAY_MS);
  return null;
}

export function resolveReadingConfirmation(reading, now = new Date()) {
  if (!reading) return null;
  const deadline = resolveReadingDeadline(reading);
  const nowDate = parseDateTime(now) || new Date();

  if (reading.confirmationStatus === 'CONFIRMED') {
    return {
      status: 'CONFIRMED',
      confirmedAt: parseDateTime(reading.confirmedAt) || deadline,
      autoConfirmAt: deadline,
    };
  }
  if (reading.confirmationStatus === 'AUTO_CONFIRMED') {
    return {
      status: 'AUTO_CONFIRMED',
      confirmedAt: parseDateTime(reading.confirmedAt) || deadline,
      autoConfirmAt: deadline,
    };
  }
  if (deadline && deadline.getTime() <= nowDate.getTime()) {
    return {
      status: 'AUTO_CONFIRMED',
      confirmedAt: deadline,
      autoConfirmAt: deadline,
    };
  }
  return {
    status: 'PENDING',
    confirmedAt: null,
    autoConfirmAt: deadline,
  };
}

function buildPeriodDisputeState(meterDisputes = [], roomId, monthKey) {
  const periodDisputes = (meterDisputes || [])
    .filter(
      dispute =>
        sameId(dispute?.roomId, roomId)
        && extractMonthKey(dispute?.recordedPeriod) === monthKey
    )
    .sort((left, right) => Number(right?.id ?? 0) - Number(left?.id ?? 0));

  const latestDispute = periodDisputes[0] || null;
  const resolvedDisputes = periodDisputes.filter(
    dispute => String(dispute?.status || '').toUpperCase() === 'RESOLVED'
  );
  const pendingDisputes = periodDisputes.filter(
    dispute => String(dispute?.status || '').toUpperCase() === 'PENDING'
  );
  const rejectedDisputes = periodDisputes.filter(
    dispute => String(dispute?.status || '').toUpperCase() === 'REJECTED'
  );

  const hasResolvedDispute = resolvedDisputes.length > 0;
  const hasPendingDispute = !hasResolvedDispute && pendingDisputes.length > 0;
  const hasRejectedDispute = !hasResolvedDispute && !hasPendingDispute && rejectedDisputes.length > 0;

  return {
    latestDispute,
    latestResolvedDispute: resolvedDisputes[0] || null,
    latestRejectedDispute: rejectedDisputes[0] || null,
    hasResolvedDispute,
    hasPendingDispute,
    hasRejectedDispute,
  };
}

function resolvePeriodConfirmation(readings, now, disputeState = {}) {
  const {
    hasResolvedDispute = false,
    hasPendingDispute = false,
    hasRejectedDispute = false,
    latestResolvedDispute = null,
  } = disputeState;

  const items = readings.map(r => resolveReadingConfirmation(r, now)).filter(Boolean);
  if (items.length === 0) {
    return {
      confirmationStatus: 'PENDING',
      needsConfirmation: false,
      confirmedAt: null,
      autoConfirmAt: null,
      confirmedByDispute: false,
      hasPendingDispute: false,
      hasResolvedDispute: false,
      hasRejectedDispute: false,
      confirmationText: 'Chưa có dữ liệu',
    };
  }

  const latestConfirmedAt = items
    .map(item => item.confirmedAt)
    .filter(Boolean)
    .sort((a, b) => b.getTime() - a.getTime())[0] || null;
  const latestDeadline = items
    .map(item => item.autoConfirmAt)
    .filter(Boolean)
    .sort((a, b) => b.getTime() - a.getTime())[0] || null;

  if (hasResolvedDispute) {
    const resolvedAt = parseDateTime(latestResolvedDispute?.resolvedAt || latestResolvedDispute?.updatedAt);
    const effectiveConfirmedAt = latestConfirmedAt || resolvedAt;
    return {
      confirmationStatus: 'CONFIRMED',
      needsConfirmation: false,
      confirmedAt: effectiveConfirmedAt ? effectiveConfirmedAt.toISOString() : null,
      autoConfirmAt: latestDeadline ? latestDeadline.toISOString() : null,
      confirmedByDispute: true,
      hasPendingDispute: false,
      hasResolvedDispute: true,
      hasRejectedDispute: false,
      confirmationText: 'Đã xác nhận',
    };
  }

  const hasRawPending = readings.some(r => !r?.confirmationStatus || r.confirmationStatus === 'PENDING');
  if (hasPendingDispute && hasRawPending) {
    const earliestDeadline = readings
      .map(resolveReadingDeadline)
      .filter(Boolean)
      .sort((a, b) => a.getTime() - b.getTime())[0] || null;
    return {
      confirmationStatus: 'DISPUTING',
      needsConfirmation: false,
      confirmedAt: null,
      autoConfirmAt: earliestDeadline ? earliestDeadline.toISOString() : null,
      confirmedByDispute: false,
      hasPendingDispute: true,
      hasResolvedDispute: false,
      hasRejectedDispute: false,
      confirmationText: 'Đang khiếu nại',
    };
  }

  const pendingItems = items.filter(item => item.status === 'PENDING');
  if (pendingItems.length > 0) {
    const earliestDeadline = pendingItems
      .map(item => item.autoConfirmAt)
      .filter(Boolean)
      .sort((a, b) => a.getTime() - b.getTime())[0] || null;
    return {
      confirmationStatus: 'PENDING',
      needsConfirmation: true,
      confirmedAt: null,
      autoConfirmAt: earliestDeadline ? earliestDeadline.toISOString() : null,
      confirmedByDispute: false,
      hasPendingDispute: false,
      hasResolvedDispute: false,
      hasRejectedDispute,
      confirmationText: 'Chờ xác nhận',
    };
  }

  if (items.some(item => item.status === 'CONFIRMED')) {
    return {
      confirmationStatus: 'CONFIRMED',
      needsConfirmation: false,
      confirmedAt: latestConfirmedAt ? latestConfirmedAt.toISOString() : null,
      autoConfirmAt: latestDeadline ? latestDeadline.toISOString() : null,
      confirmedByDispute: false,
      hasPendingDispute: false,
      hasResolvedDispute: false,
      hasRejectedDispute: false,
      confirmationText: 'Đã xác nhận',
    };
  }

  return {
    confirmationStatus: 'AUTO_CONFIRMED',
    needsConfirmation: false,
    confirmedAt: latestConfirmedAt ? latestConfirmedAt.toISOString() : null,
    autoConfirmAt: latestDeadline ? latestDeadline.toISOString() : null,
    confirmedByDispute: false,
    hasPendingDispute: false,
    hasResolvedDispute: false,
    hasRejectedDispute: false,
    confirmationText: 'Tự động xác nhận (24h)',
  };
}

function resolvePeriodStatus(invoice, recorded) {
  const invoiceStatus = invoice?.status || null;
  if (invoiceStatus === 'PAID') {
    return { paid: true, statusTone: 'paid', statusText: 'Đã thanh toán' };
  }
  if (invoiceStatus === 'OVERDUE') {
    return { paid: false, statusTone: 'overdue', statusText: 'Hóa đơn quá hạn' };
  }
  if (invoiceStatus === 'PARTIAL') {
    return { paid: false, statusTone: 'unpaid', statusText: 'Thanh toán một phần' };
  }
  if (invoiceStatus === 'UNPAID') {
    return { paid: false, statusTone: 'unpaid', statusText: 'Chờ thanh toán hóa đơn' };
  }
  if (invoiceStatus === 'PENDING_METER') {
    return { paid: false, statusTone: 'pending', statusText: 'Hóa đơn chờ chốt điện nước' };
  }
  if (recorded) {
    return { paid: false, statusTone: 'no_invoice', statusText: 'Đã chốt số • Chưa xuất hóa đơn' };
  }
  return { paid: false, statusTone: 'pending', statusText: 'Chưa chốt đủ điện & nước' };
}

export function selectTenantMeterHistory({
  room,
  readings = [],
  invoices = [],
  meterDisputes = [],
  billingMonth = '',
  utilityPrices = { elecPrice: 3500, waterPrice: 25000 },
  now = new Date(),
} = {}) {
  if (room?.id == null) return [];

  const byMonth = new Map();

  for (const reading of readings || []) {
    if (!sameId(reading?.roomId, room.id)) continue;
    const monthKey = extractMonthKey(reading.readingDate);
    if (!monthKey) continue;

    if (!byMonth.has(monthKey)) {
      byMonth.set(monthKey, { electricity: null, water: null });
    }
    const bucket = byMonth.get(monthKey);
    if (reading.meterType === 'ELECTRICITY') {
      bucket.electricity = pickLatestReading(bucket.electricity, reading);
    } else if (reading.meterType === 'WATER') {
      bucket.water = pickLatestReading(bucket.water, reading);
    }
  }

  const defaultElecPrice = Number(utilityPrices?.elecPrice ?? 3500);
  const defaultWaterPrice = Number(utilityPrices?.waterPrice ?? 25000);
  const roomNumber = room.number || room.roomNumber || `P.${room.id}`;
  const houseName = room.house || room.houseName || room.houseCode || '';
  const houseCode = room.houseCode || '';

  return [...byMonth.entries()]
    .sort(([leftMonth], [rightMonth]) => rightMonth.localeCompare(leftMonth))
    .map(([monthKey, { electricity, water }]) => {
      const hasElectricity = Boolean(electricity);
      const hasWater = Boolean(water);
      const recorded = hasElectricity && hasWater;

      const oldElec = hasElectricity ? Number(electricity.oldReading ?? 0) : null;
      const newElec = hasElectricity ? Number(electricity.newReading ?? 0) : null;
      const elecUnitPrice = Number(electricity?.unitPrice ?? defaultElecPrice);
      const elecUsed = hasElectricity
        ? (electricity.usageAmount != null ? Number(electricity.usageAmount) : Math.max(0, newElec - oldElec))
        : 0;
      const elecCost = hasElectricity
        ? (electricity.fee != null ? Number(electricity.fee) : elecUsed * elecUnitPrice)
        : 0;

      const oldWater = hasWater ? Number(water.oldReading ?? 0) : null;
      const newWater = hasWater ? Number(water.newReading ?? 0) : null;
      const waterUnitPrice = Number(water?.unitPrice ?? defaultWaterPrice);
      const waterUsed = hasWater
        ? (water.usageAmount != null ? Number(water.usageAmount) : Math.max(0, newWater - oldWater))
        : 0;
      const waterCost = hasWater
        ? (water.fee != null ? Number(water.fee) : waterUsed * waterUnitPrice)
        : 0;

      const totalUtilityCost = elecCost + waterCost;
      const matchedInvoice = pickBestInvoice(invoices, room.id, monthKey);
      const { paid, statusTone, statusText } = resolvePeriodStatus(matchedInvoice, recorded);
      const disputeState = buildPeriodDisputeState(meterDisputes, room.id, monthKey);
      const confirmation = resolvePeriodConfirmation([electricity, water].filter(Boolean), now, disputeState);

      return {
        id: `meter-${monthKey}-${room.id}`,
        monthKey,
        label: formatMonthLabel(monthKey),
        isCurrent: Boolean(billingMonth) && monthKey === billingMonth,
        roomId: room.id,
        room: roomNumber,
        house: houseName,
        houseCode,
        hasElectricity,
        hasWater,
        recorded,
        elecReadingDate: electricity?.readingDate || null,
        waterReadingDate: water?.readingDate || null,
        oldElec,
        newElec,
        elecUsed,
        elecUnitPrice,
        elecCost,
        oldWater,
        newWater,
        waterUsed,
        waterUnitPrice,
        waterCost,
        totalUtilityCost,
        paid,
        invoiceId: matchedInvoice?.id ?? null,
        invoiceCode: matchedInvoice?.code || matchedInvoice?.invoiceCode || null,
        invoiceStatus: matchedInvoice?.status || null,
        statusTone,
        statusText,
        latestDispute: disputeState.latestDispute,
        ...confirmation,
      };
    });
}

export function countPendingMeterConfirmations({ activeContracts = [], readings = [], meterDisputes = [], now = new Date() } = {}) {
  const roomIds = new Set(
    (activeContracts || []).map(contract => contract?.roomId).filter(id => id != null).map(String)
  );
  if (roomIds.size === 0) return 0;

  let total = 0;
  for (const roomId of roomIds) {
    const history = selectTenantMeterHistory({ room: { id: roomId }, readings, meterDisputes, now });
    total += history.filter(item => item.needsConfirmation).length;
  }
  return total;
}

export function filterTenantMeterHistory(history = [], statusFilter = 'ALL', searchQuery = '') {
  const query = String(searchQuery || '').trim().toLowerCase();
  return (history || []).filter((item) => {
    if (statusFilter === 'NEED_CONFIRM' && !item.needsConfirmation) return false;
    if (statusFilter === 'PAID' && item.statusTone !== 'paid') return false;
    if (statusFilter === 'UNPAID' && item.statusTone !== 'unpaid' && item.statusTone !== 'overdue') return false;
    if (statusFilter === 'PENDING' && item.statusTone !== 'pending' && item.statusTone !== 'no_invoice') return false;

    if (!query) return true;
    return [item.label, item.monthKey, item.room, item.house, item.invoiceCode, item.statusText, item.confirmationText]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(query));
  });
}
