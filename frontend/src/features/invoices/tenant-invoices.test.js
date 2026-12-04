import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createInvoicesCommands } from './api/invoices.commands.js';
import { filterTenantInvoices, selectTenantInvoices } from './tenant-invoices.js';

test('tenant invoice history uses tenant IDs and lists confirmed deposits only', () => {
  const invoices = [
    { id: 1, tenantId: '7', room: '101', status: 'OVERDUE', code: 'HD-A' },
    { id: 2, tenantId: 8, room: '101', status: 'PAID' },
  ];
  const contracts = [
    { id: 3, tenantId: 7, depositPaid: true, depositAmount: 2000000 },
    { id: 4, tenantId: 7, depositPaid: false, depositAmount: 2000000 },
    { id: 5, tenantId: 8, depositPaid: true, depositAmount: 2000000 },
  ];
  const rows = selectTenantInvoices(invoices, contracts, { id: 7 });

  assert.deepEqual(rows.map(row => row.id), [1, 'deposit-3']);
  assert.deepEqual(filterTenantInvoices(rows, 'DEPOSIT', 'PAID', '').map(row => row.id), ['deposit-3']);
  assert.deepEqual(filterTenantInvoices(rows, 'MONTHLY', 'UNPAID', 'hd-a').map(row => row.id), [1]);
  assert.deepEqual(filterTenantInvoices(rows, 'DEPOSIT', 'UNPAID', ''), []);
});

test('roommates see monthly invoices for their active shared contract without claiming representative deposits', () => {
  const invoices = [
    { id: 10, contractId: 300, tenantId: 7, room: 'P.201', status: 'UNPAID', code: 'HD-201' },
    { id: 11, contractId: 301, tenantId: 9, room: 'P.202', status: 'UNPAID', code: 'HD-202' },
  ];
  const contracts = [
    { id: 300, tenantId: 7, depositPaid: true, depositAmount: 3000000, roomNumber: 'P.201' },
  ];
  const roommate = { id: 8, fullName: 'Tran Roommate' };
  const activeContracts = [{ id: 300, tenantId: 7, roomId: 201, status: 'ACTIVE' }];

  const rows = selectTenantInvoices(invoices, contracts, roommate, activeContracts);

  assert.deepEqual(rows.map(row => row.id), [10]);
  assert.equal(rows[0].isSharedRoomInvoice, true);
});

test('selectTenantInvoices sorts newest created invoices and deposits first', () => {
  const invoices = [
    { id: 1, tenantId: 7, monthKey: '2026-09', code: 'HD-202609-01', createdAt: '2026-12-01T10:00:00' },
    { id: 6, tenantId: 7, monthKey: '2026-11', code: 'HD-202611-01', createdAt: '2026-12-01T10:00:00' },
    { id: 9, tenantId: 7, monthKey: '2026-12', code: 'HD-202612-01', createdAt: '2026-12-04T09:00:00' },
  ];
  const contracts = [
    { id: 1, tenantId: 7, depositPaid: true, depositAmount: 3500000, depositPaidAt: '2026-08-25T10:00:00', contractCode: 'HD-2026-001' },
    { id: 2, tenantId: 7, depositPaid: true, depositAmount: 4000000, depositPaidAt: '2026-12-04T14:30:00', contractCode: 'HD-2026-002' },
  ];

  const rows = selectTenantInvoices(invoices, contracts, { id: 7 });

  assert.deepEqual(rows.map(row => row.code), [
    'COC-HD-2026-002',
    'HD-202612-01',
    'HD-202611-01',
    'HD-202609-01',
    'COC-HD-2026-001',
  ]);
});

test('a failed manual payment confirmation propagates its error without marking the invoice paid', async () => {
  const invoice = { id: 1, status: 'UNPAID' };
  const failure = new Error('Payment confirmation failed');
  const { payInvoice } = createInvoicesCommands({
    view: { allInvoices: [invoice] },
    find: () => invoice,
    api: { post: async () => { throw failure; } },
    request: async () => { throw failure; },
    setState: () => assert.fail('A failed confirmation must not update invoice state'),
    refreshData: async () => assert.fail('A failed confirmation must not refresh invoice state'),
  });

  await assert.rejects(payInvoice(invoice.id), error => error === failure);
});
