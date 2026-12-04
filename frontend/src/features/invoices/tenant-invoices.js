const sameId = (left, right) => left != null && right != null && String(left) === String(right);
const belongsToTenant = (record, tenant) => sameId(record?.tenantId, tenant?.id);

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
    code: contract.depositInvoiceCode || `COC-${contract.contractCode || contract.id}`,
    room: contract.roomNumber,
    house: contract.houseName || contract.houseCode,
    tenant: contract.tenantName || tenant.fullName,
    month: 'Ký quỹ hợp đồng',
    total: Number(contract.depositAmount),
    status: 'PAID',
    paidAt: contract.depositPaidAt,
    invoiceType: 'DEPOSIT',
  }))];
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
