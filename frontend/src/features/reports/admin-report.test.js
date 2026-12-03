import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizeAdminReport } from './admin-report.js';

test('report uses the selected months and keeps years separate', () => {
  const result = summarizeAdminReport(['2026-09', '2026-10'], {
    invoices: [
      { month: 'Tháng 09/2026', monthKey: '2026-09', status: 'PAID', totalAmount: 2000000 },
      { monthKey: '2025-09', status: 'PAID', totalAmount: 5000000 },
      { monthKey: '2026-10', status: 'UNPAID', totalAmount: 9000000 }
    ],
    saasInvoices: [
      { paidAt: '2026-10-01T12:00:00', status: 'PAID', amount: '1000000' },
      { paidAt: '2025-10-01T12:00:00', status: 'PAID', amount: 8000000 }
    ]
  });

  assert.deepEqual(result, {
    totalGmv: 2000000,
    totalSaasRevenue: 1000000,
    chartData: [
      { month: '09/2026', revenue: 0, profit: 2 },
      { month: '10/2026', revenue: 1, profit: 0 }
    ]
  });
});
