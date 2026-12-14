import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  countPendingMeterConfirmations,
  filterTenantMeterHistory,
  formatDisplayDate,
  selectTenantMeterHistory
} from './tenant-meters.js';

test('selectTenantMeterHistory returns empty list when room has no real readings', () => {
  const room = { id: 101, number: 'P.101', house: 'Nhà Trọ Cầu Giấy' };
  const otherRoomReadings = [
    { id: 1, roomId: 202, meterType: 'ELECTRICITY', oldReading: 100, newReading: 150, readingDate: '2026-09-01', unitPrice: 3500 },
  ];

  assert.deepEqual(selectTenantMeterHistory({ room, readings: [], invoices: [], billingMonth: '2026-09' }), []);
  assert.deepEqual(selectTenantMeterHistory({ room, readings: otherRoomReadings, invoices: [], billingMonth: '2026-09' }), []);
});

test('selectTenantMeterHistory groups real readings by month and syncs status with real invoices', () => {
  const room = { id: 101, number: 'P.101', house: 'Cơ Sở 1', houseCode: 'CS-01' };
  const readings = [
    { id: 1, roomId: 101, meterType: 'ELECTRICITY', oldReading: 100, newReading: 140, readingDate: '2026-08-01', unitPrice: 3500, usageAmount: 40, fee: 140000 },
    { id: 2, roomId: 101, meterType: 'WATER', oldReading: 10, newReading: 14, readingDate: '2026-08-01', unitPrice: 25000, usageAmount: 4, fee: 100000 },
    { id: 3, roomId: 101, meterType: 'ELECTRICITY', oldReading: 140, newReading: 185, readingDate: '2026-09-01', unitPrice: 3800 },
    { id: 4, roomId: 101, meterType: 'ELECTRICITY', oldReading: 140, newReading: 190, readingDate: '2026-09-01', unitPrice: 3800 },
    { id: 5, roomId: 101, meterType: 'WATER', oldReading: 14, newReading: 20, readingDate: '2026-09-01', unitPrice: 25000 },
    { id: 6, roomId: 101, meterType: 'ELECTRICITY', oldReading: 190, newReading: 210, readingDate: '2026-10-01', unitPrice: 3800 },
  ];
  const invoices = [
    { id: 11, roomId: 101, monthKey: '2026-08', code: 'HD-202608-11', status: 'PAID' },
    { id: 12, roomId: 101, monthKey: '2026-09', code: 'HD-202609-12', status: 'CANCELLED' },
    { id: 13, roomId: 101, monthKey: '2026-09', code: 'HD-202609-13', status: 'UNPAID' },
  ];

  const history = selectTenantMeterHistory({ room, readings, invoices, billingMonth: '2026-09' });

  assert.deepEqual(history.map(item => item.monthKey), ['2026-10', '2026-09', '2026-08']);

  // 2026-10: only electricity recorded, no invoice yet
  assert.equal(history[0].hasElectricity, true);
  assert.equal(history[0].hasWater, false);
  assert.equal(history[0].recorded, false);
  assert.equal(history[0].invoiceId, null);
  assert.equal(history[0].statusTone, 'pending');

  // 2026-09: picks latest electricity reading (id 4 -> newReading 190) and non-cancelled invoice (id 13)
  assert.equal(history[1].isCurrent, true);
  assert.equal(history[1].newElec, 190);
  assert.equal(history[1].elecUsed, 50);
  assert.equal(history[1].elecCost, 190000);
  assert.equal(history[1].waterUsed, 6);
  assert.equal(history[1].waterCost, 150000);
  assert.equal(history[1].totalUtilityCost, 340000);
  assert.equal(history[1].invoiceId, 13);
  assert.equal(history[1].invoiceCode, 'HD-202609-13');
  assert.equal(history[1].paid, false);
  assert.equal(history[1].statusTone, 'unpaid');

  // 2026-08: paid invoice
  assert.equal(history[2].paid, true);
  assert.equal(history[2].invoiceId, 11);
  assert.equal(history[2].statusTone, 'paid');
});

test('selectTenantMeterHistory flags recorded readings with no generated invoice clearly', () => {
  const room = { id: 105, number: 'P.105' };
  const readings = [
    { id: 1, roomId: 105, meterType: 'ELECTRICITY', oldReading: 10, newReading: 20, readingDate: '2026-09-01', unitPrice: 3500 },
    { id: 2, roomId: 105, meterType: 'WATER', oldReading: 1, newReading: 3, readingDate: '2026-09-01', unitPrice: 25000 },
  ];

  const [period] = selectTenantMeterHistory({ room, readings, invoices: [], billingMonth: '2026-09' });

  assert.equal(period.recorded, true);
  assert.equal(period.paid, false);
  assert.equal(period.invoiceId, null);
  assert.equal(period.statusTone, 'no_invoice');
  assert.equal(period.elecReadingDate, '2026-09-01');
  assert.equal(period.waterReadingDate, '2026-09-01');
  assert.equal(formatDisplayDate('2026-09-05'), '05/09/2026');
});

test('filterTenantMeterHistory filters by status tab and search query', () => {
  const history = [
    { id: '1', monthKey: '2026-10', label: 'Tháng 10/2026', statusTone: 'pending', statusText: 'Chưa chốt đủ điện & nước', invoiceCode: null },
    { id: '2', monthKey: '2026-09', label: 'Tháng 09/2026', statusTone: 'unpaid', statusText: 'Chờ thanh toán hóa đơn', invoiceCode: 'HD-202609-13' },
    { id: '3', monthKey: '2026-08', label: 'Tháng 08/2026', statusTone: 'paid', statusText: 'Đã thanh toán', invoiceCode: 'HD-202608-11' },
  ];

  assert.deepEqual(filterTenantMeterHistory(history, 'UNPAID', '').map(item => item.id), ['2']);
  assert.deepEqual(filterTenantMeterHistory(history, 'PAID', '').map(item => item.id), ['3']);
  assert.deepEqual(filterTenantMeterHistory(history, 'PENDING', '').map(item => item.id), ['1']);
  assert.deepEqual(filterTenantMeterHistory(history, 'ALL', 'hd-202608').map(item => item.id), ['3']);
  assert.deepEqual(filterTenantMeterHistory(history, 'ALL', '09/2026').map(item => item.id), ['2']);
});

test('meter readings require tenant confirmation within 24h and auto-confirm after 24h', () => {
  const room = { id: 101, number: 'P.101' };
  const now = new Date('2026-12-04T12:00:00Z');
  const readings = [
    // Within 24h window -> PENDING
    {
      id: 1,
      roomId: 101,
      meterType: 'ELECTRICITY',
      oldReading: 100,
      newReading: 150,
      readingDate: '2026-12-01',
      unitPrice: 3500,
      confirmationStatus: 'PENDING',
      createdAt: '2026-12-04T06:00:00Z',
      autoConfirmAt: '2026-12-05T06:00:00Z',
    },
    // Past 24h window -> AUTO_CONFIRMED even if raw status was PENDING
    {
      id: 2,
      roomId: 101,
      meterType: 'ELECTRICITY',
      oldReading: 50,
      newReading: 100,
      readingDate: '2026-11-01',
      unitPrice: 3500,
      confirmationStatus: 'PENDING',
      createdAt: '2026-12-01T06:00:00Z',
      autoConfirmAt: '2026-12-02T06:00:00Z',
    },
    // Explicitly confirmed by tenant
    {
      id: 3,
      roomId: 101,
      meterType: 'ELECTRICITY',
      oldReading: 10,
      newReading: 50,
      readingDate: '2026-10-01',
      unitPrice: 3500,
      confirmationStatus: 'CONFIRMED',
      confirmedAt: '2026-10-01T10:00:00Z',
    },
  ];

  const history = selectTenantMeterHistory({ room, readings, now });
  assert.equal(history[0].monthKey, '2026-12');
  assert.equal(history[0].confirmationStatus, 'PENDING');
  assert.equal(history[0].needsConfirmation, true);

  assert.equal(history[1].monthKey, '2026-11');
  assert.equal(history[1].confirmationStatus, 'AUTO_CONFIRMED');
  assert.equal(history[1].needsConfirmation, false);

  assert.equal(history[2].monthKey, '2026-10');
  assert.equal(history[2].confirmationStatus, 'CONFIRMED');
  assert.equal(history[2].needsConfirmation, false);

  assert.equal(
    countPendingMeterConfirmations({ activeContracts: [{ roomId: 101 }], readings, now }),
    1
  );
  assert.deepEqual(
    filterTenantMeterHistory(history, 'NEED_CONFIRM', '').map(item => item.monthKey),
    ['2026-12']
  );
});

test('dispute lifecycle syncs confirmation state across pending, rejected, and resolved', () => {
  const room = { id: 332, number: '101' };
  const now = new Date('2027-01-01T12:00:00Z');
  const readings = [
    {
      id: 40,
      roomId: 332,
      meterType: 'ELECTRICITY',
      oldReading: 100,
      newReading: 110,
      readingDate: '2027-01-01',
      unitPrice: 3500,
      confirmationStatus: 'PENDING',
      createdAt: '2027-01-01T08:00:00Z',
    },
    {
      id: 41,
      roomId: 332,
      meterType: 'WATER',
      oldReading: 10,
      newReading: 15,
      readingDate: '2027-01-01',
      unitPrice: 25000,
      confirmationStatus: 'PENDING',
      createdAt: '2027-01-01T08:00:00Z',
    },
  ];

  // Pending dispute pauses confirmation & hides confirm/dispute actions
  const [disputing] = selectTenantMeterHistory({
    room,
    readings,
    meterDisputes: [{ id: 1, roomId: 332, recordedPeriod: '2027-01', status: 'PENDING' }],
    now,
  });
  assert.equal(disputing.confirmationStatus, 'DISPUTING');
  assert.equal(disputing.needsConfirmation, false);
  assert.equal(disputing.hasPendingDispute, true);
  assert.equal(
    countPendingMeterConfirmations({
      activeContracts: [{ roomId: 332 }],
      readings,
      meterDisputes: [{ id: 1, roomId: 332, recordedPeriod: '2027-01', status: 'PENDING' }],
      now,
    }),
    0
  );

  // Rejected dispute returns to PENDING with hasRejectedDispute=true so tenant can confirm or re-dispute
  const [rejected] = selectTenantMeterHistory({
    room,
    readings,
    meterDisputes: [{ id: 1, roomId: 332, recordedPeriod: '2027-01', status: 'REJECTED', resolutionNotes: 'Ảnh mờ' }],
    now,
  });
  assert.equal(rejected.confirmationStatus, 'PENDING');
  assert.equal(rejected.needsConfirmation, true);
  assert.equal(rejected.hasRejectedDispute, true);

  // Resolved dispute marks the whole period CONFIRMED (even if sibling reading hadn't synced yet)
  const [resolved] = selectTenantMeterHistory({
    room,
    readings,
    meterDisputes: [
      { id: 1, roomId: 332, recordedPeriod: '2027-01', status: 'REJECTED' },
      { id: 2, roomId: 332, recordedPeriod: '2027-01', status: 'RESOLVED', resolvedAt: '2027-01-01T10:00:00Z' },
    ],
    now,
  });
  assert.equal(resolved.confirmationStatus, 'CONFIRMED');
  assert.equal(resolved.needsConfirmation, false);
  assert.equal(resolved.confirmedByDispute, true);
});
