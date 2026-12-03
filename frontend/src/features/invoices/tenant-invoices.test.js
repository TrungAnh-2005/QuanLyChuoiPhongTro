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
