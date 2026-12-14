const sameId = (left, right) => left != null && right != null && String(left) === String(right);
const belongsToTenant = (record, tenant) => sameId(record?.tenantId, tenant?.id);

function parseTimestamp(value) {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.getTime();
  }
  if (Array.isArray(value) && value.length >= 3) {
    const [year, month, day, hour = 0, minute = 0, second = 0] = value;
    const parsed = new Date(year, month - 1, day, hour, minute, second).getTime();
    return Number.isNaN(parsed) ? null : parsed;
  }
  const parsed = new Date(value).getTime();
  return Number.isNaN(parsed) ? null : parsed;
}

function getPeriodRank(record) {
  const match = String(record?.monthKey || '').match(/^(\d{4})-(\d{2})$/);
  if (match) return Number(match[1]) * 100 + Number(match[2]);
  if (record?.year != null && record?.month != null) {
    const year = Number(record.year);
    const month = Number(record.month);
    if (Number.isInteger(year) && Number.isInteger(month)) return year * 100 + month;
  }
  return 0;
}

function getNumericId(record) {
  const num = Number(record?.sortId ?? record?.id);
  return Number.isFinite(num) ? num : 0;
}

export function compareInvoicesNewestFirst(left, right) {
  const leftTime = parseTimestamp(left.createdAt ?? left.paidAt);
  const rightTime = parseTimestamp(right.createdAt ?? right.paidAt);
  if (leftTime != null && rightTime != null && leftTime !== rightTime) {
    return rightTime - leftTime;
  }
  if ((leftTime != null) !== (rightTime != null)) {
    return rightTime != null ? 1 : -1;
  }

  const periodDiff = getPeriodRank(right) - getPeriodRank(left);
  if (periodDiff !== 0) return periodDiff;

  if (left.invoiceType !== right.invoiceType) {
    return left.invoiceType === 'MONTHLY' ? -1 : 1;
  }

  return getNumericId(right) - getNumericId(left);
}

export function selectTenantInvoices(invoices, contracts, tenant, activeContracts = []) {
  if (tenant?.id == null) return [];

  const sharedContractIds = new Set(
    (activeContracts || []).map(contract => contract?.id).filter(id => id != null).map(String)
  );
  const belongsToSharedContract = invoice =>
    invoice?.contractId != null && sharedContractIds.has(String(invoice.contractId));

  const monthly = (invoices || [])
    .filter(invoice => belongsToTenant(invoice, tenant) || belongsToSharedContract(invoice))
    .map(invoice => ({
      ...invoice,
      invoiceType: 'MONTHLY',
      isSharedRoomInvoice: !belongsToTenant(invoice, tenant) && belongsToSharedContract(invoice),
    }));
  const deposits = (contracts || []).filter(contract => belongsToTenant(contract, tenant)
    && contract.depositPaid && Number(contract.depositAmount) > 0);

  return [...monthly, ...deposits.map(contract => ({
    id: `deposit-${contract.id}`,
    sortId: contract.id,
    code: contract.depositInvoiceCode || `COC-${contract.contractCode || contract.id}`,
    room: contract.roomNumber,
    house: contract.houseName || contract.houseCode,
    tenant: contract.tenantName || tenant.fullName,
    month: 'Ký quỹ hợp đồng',
    total: Number(contract.depositAmount),
    status: 'PAID',
    paidAt: contract.depositPaidAt,
    createdAt: contract.depositPaidAt || contract.createdAt || contract.startDate || null,
    invoiceType: 'DEPOSIT',
  }))].sort(compareInvoicesNewestFirst);
}

export const isInvoicePayable = invoice => invoice.invoiceType !== 'DEPOSIT'
  && ['UNPAID', 'OVERDUE'].includes(invoice.status);

export function filterTenantInvoices(invoices, type, status, search) {
  const query = search.trim().toLowerCase();
  return invoices.filter(invoice => {
    if (type !== 'ALL' && invoice.invoiceType !== type) return false;
    if (status === 'PAID' && invoice.status !== 'PAID') return false;
    if (status === 'UNPAID' && !isInvoicePayable(invoice)) return false;
    return !query || [invoice.code, invoice.id, invoice.room, invoice.month]
      .some(value => String(value ?? '').toLowerCase().includes(query));
  });
}

const PAYMENT_METHOD_LABELS = {
  WALLET: 'Số dư ví',
  VNPAY: 'VNPay',
  MOMO: 'MoMo',
  SEPAY: 'Chuyển khoản (SePay)',
  BANK_TRANSFER: 'Chuyển khoản (SePay)',
  ONLINE: 'Thanh toán trực tuyến',
  CASH: 'Tiền mặt',
};

export function formatPaymentMethodLabel(method) {
  if (!method) return 'Đã xác nhận';
  const normalized = String(method).trim().toUpperCase();
  return PAYMENT_METHOD_LABELS[normalized] || String(method);
}

export function formatInvoiceDateTime(raw) {
  if (!raw) return '';
  let date;
  if (Array.isArray(raw) && raw.length >= 3) {
    const [year, month, day, hour = 0, minute = 0, second = 0] = raw;
    date = new Date(year, month - 1, day, hour, minute, second);
  } else {
    date = new Date(raw);
  }
  if (Number.isNaN(date.getTime())) return String(raw);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())} • ${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
}
