import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildAdminPlatformAnalytics, summarizeAdminReport } from './admin-report.js';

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

test('buildAdminPlatformAnalytics computes trial conversion, overdue SaaS, and top landlords', () => {
  const result = buildAdminPlatformAnalytics({
    landlords: [
      { id: 1, username: 'staff1', fullName: 'Chu Tro A', packageCode: 'PRO', status: 'ACTIVE' },
      { id: 2, username: 'staff2', fullName: 'Chu Tro B', packageCode: 'TRIAL', status: 'ACTIVE' },
    ],
    boardingHouses: [
      { id: 10, code: 'CS-01', managerUsername: 'staff1' },
      { id: 11, code: 'CS-02', managerUsername: 'staff2' },
    ],
    rooms: [
      { id: 101, houseCode: 'CS-01', status: 'OCCUPIED' },
      { id: 102, houseCode: 'CS-01', status: 'AVAILABLE' },
      { id: 201, houseCode: 'CS-02', status: 'OCCUPIED' },
    ],
    invoices: [
      { id: 1, houseCode: 'CS-01', status: 'PAID', totalAmount: 5000000 },
      { id: 2, houseCode: 'CS-02', status: 'PAID', totalAmount: 2000000 },
    ],
    saasInvoices: [
      { id: 50, landlordId: 1, status: 'PAID', amount: 1500000 },
      { id: 51, landlordId: 2, status: 'UNPAID', amount: 500000, dueDate: '2026-01-01' },
    ],
    now: new Date('2026-12-12T00:00:00Z'),
  });

  assert.equal(result.paidLandlordsCount, 1);
  assert.equal(result.trialConversionRate, 50);
  assert.equal(result.overdueSaasCount, 1);
  assert.equal(result.overdueSaasAmount, 500000);
  assert.equal(result.topLandlords[0].fullName, 'Chu Tro A');
  assert.equal(result.topLandlords[0].occupancyRate, 50);
  assert.equal(result.topLandlords[0].gmv, 5000000);
});
