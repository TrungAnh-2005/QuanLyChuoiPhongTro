import test from 'node:test';
import assert from 'node:assert/strict';
import { getSidebarBadges, getStaffPendingRoomQueues } from './sidebarBadges.js';

test('admin sidebar badges count pending KYC, pending houses, and unpaid SaaS invoices', () => {
  const badges = getSidebarBadges({
    role: 'ADMIN',
    data: {
      landlordProfiles: [
        { id: 1, kycStatus: 'PENDING' },
        { id: 2, kycStatus: 'APPROVED' },
      ],
      boardingHouses: [
        { id: 10, status: 'PENDING_APPROVAL' },
        { id: 11, status: 'PENDING_APPROVAL' },
        { id: 12, status: 'ACTIVE' },
      ],
      saasInvoices: [
        { id: 20, status: 'UNPAID' },
        { id: 21, status: 'PAID' },
      ],
    },
  });

  assert.deepEqual(badges, {
    '/admin/landlords': { count: 1, tone: 'amber' },
    '/admin/houses': { count: 2, tone: 'amber' },
    '/admin/saas-invoices': { count: 1, tone: 'rose' },
  });
});

test('staff sidebar badges stay scoped to managed houses and match pending room queues count', () => {
  const user = { id: 5, username: 'staff1', role: 'STAFF' };
  const data = {
    boardingHouses: [
      { id: 1, code: 'CS-01', managerUsername: 'staff1' },
      { id: 2, code: 'CS-02', managerUsername: 'staff2' },
    ],
    rooms: [
      { id: 101, number: 'P.101', houseCode: 'CS-01' },
      { id: 201, number: 'P.201', houseCode: 'CS-02' },
    ],
    roomRequests: [
      { id: 1, type: 'CHECKOUT', contractId: 301, targetRoomId: 101, houseCode: 'CS-01', status: 'PENDING' },
      { id: 2, type: 'CHECKOUT', contractId: 301, targetRoomId: 101, houseCode: 'CS-01', status: 'PENDING' },
      { id: 3, type: 'RENT', targetRoomId: 101, houseCode: 'CS-01', status: 'HOLDING' },
      { id: 4, type: 'RENT', targetRoomId: 201, houseCode: 'CS-02', status: 'HOLDING' },
    ],
    roommateRequestsV2: [
      { id: 10, roomId: 101, status: 'PENDING' },
      { id: 11, roomId: 201, status: 'PENDING' },
    ],
    moveOutSettlements: [
      { id: 20, roomId: 101, status: 'APPROVED', refundStatus: 'PENDING' },
    ],
    roomMembers: [
      { id: 30, roomId: 101, status: 'ACTIVE', temporaryResidenceStatus: 'PENDING' },
      { id: 31, roomId: 101, status: 'ACTIVE', temporaryResidenceStatus: 'REGISTERED' },
    ],
    meters: [
      { id: 101, roomId: 101, houseCode: 'CS-01', status: 'OCCUPIED', recorded: false },
      { id: 201, roomId: 201, houseCode: 'CS-02', status: 'OCCUPIED', recorded: false },
    ],
    invoices: [
      { id: 40, roomId: 101, houseCode: 'CS-01', status: 'UNPAID' },
      { id: 41, roomId: 201, houseCode: 'CS-02', status: 'UNPAID' },
    ],
    saasInvoices: [
      { id: 50, landlordId: 5, status: 'UNPAID' },
      { id: 51, landlordId: 99, status: 'UNPAID' },
    ],
    tickets: [
      { id: 60, roomId: 101, houseCode: 'CS-01', status: 'PENDING' },
      { id: 61, roomId: 101, houseCode: 'CS-01', status: 'IN_PROGRESS' },
    ],
    meterDisputes: [
      { id: 70, roomId: 101, houseCode: 'CS-01', status: 'PENDING' },
    ],
  };

  const badges = getSidebarBadges({ role: 'STAFF', user, data });
  const queues = getStaffPendingRoomQueues(data, user);

  assert.equal(queues.totalPendingCount, 5);
  assert.deepEqual(badges, {
    '/rooms': { count: 5, tone: 'purple' },
    '/tenants': { count: 1, tone: 'amber' },
    '/meters': { count: 1, tone: 'amber' },
    '/invoices/tenant': { count: 1, tone: 'rose' },
    '/invoices/saas': { count: 1, tone: 'rose' },
    '/maintenance': { count: 2, tone: 'rose' },
  });
});

test('tenant sidebar badges count only the signed-in tenant pending actions', () => {
  const user = { id: 9, role: 'TENANT', fullName: 'Nguyen Van An' };
  const futureDeadline = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString();
  const pastDeadline = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
  const badges = getSidebarBadges({
    role: 'TENANT',
    user,
    residency: {
      currentTenant: { id: 201, fullName: 'Nguyen Van An' },
      activeContracts: [{ id: 301, roomId: 101, roomNumber: 'P.101', tenantId: 201, status: 'ACTIVE' }],
    },
    data: {
      contracts: [
        { id: 302, tenantId: 201, status: 'PENDING_SIGN' },
        { id: 303, tenantId: 999, status: 'PENDING_SIGN' },
      ],
      roomRequests: [
        { id: 1, type: 'RENT', tenantId: 201, status: 'HOLDING' },
        { id: 2, type: 'CHECKOUT', targetRoomId: 101, targetRoom: 'P.101', status: 'WAITING_ROOMMATES', roommateVotes: [] },
      ],
      readings: [
        { id: 10, roomId: 101, meterType: 'ELECTRICITY', readingDate: '2026-11-01', confirmationStatus: 'PENDING', autoConfirmAt: futureDeadline },
        { id: 11, roomId: 101, meterType: 'WATER', readingDate: '2026-11-01', confirmationStatus: 'PENDING', autoConfirmAt: futureDeadline },
        { id: 12, roomId: 101, meterType: 'ELECTRICITY', readingDate: '2026-10-01', confirmationStatus: 'PENDING', autoConfirmAt: pastDeadline },
        { id: 13, roomId: 202, meterType: 'ELECTRICITY', readingDate: '2026-11-01', confirmationStatus: 'PENDING', autoConfirmAt: futureDeadline },
      ],
      meterDisputes: [
        { id: 3, tenantId: 201, roomId: 101, status: 'PENDING' },
        { id: 4, tenantId: 999, roomId: 202, status: 'PENDING' },
      ],
      allInvoices: [
        { id: 5, tenantId: 201, status: 'UNPAID' },
        { id: 6, tenantId: 201, status: 'PAID' },
        { id: 7, tenantId: 999, status: 'UNPAID' },
      ],
      tickets: [
        { id: 8, tenantId: 201, roomId: 101, status: 'IN_PROGRESS' },
        { id: 9, tenantId: 201, roomId: 101, status: 'RESOLVED' },
      ],
    },
  });

  assert.deepEqual(badges, {
    '/': { count: 2, tone: 'purple' },
    '/rooms': { count: 1, tone: 'amber' },
    '/meters': { count: 1, tone: 'amber' },
    '/invoices': { count: 1, tone: 'rose' },
    '/maintenance': { count: 2, tone: 'amber' },
  });
});

test('roommate sidebar badges count unpaid invoices linked to their active shared contract', () => {
  const badges = getSidebarBadges({
    role: 'TENANT',
    user: { id: 12, role: 'TENANT', fullName: 'Tran Roommate' },
    residency: {
      currentTenant: { id: 202, fullName: 'Tran Roommate' },
      activeContracts: [{ id: 301, roomId: 101, roomNumber: 'P.101', tenantId: 201, status: 'ACTIVE' }],
    },
    data: {
      allInvoices: [
        { id: 5, contractId: 301, tenantId: 201, status: 'UNPAID' },
        { id: 6, contractId: 999, tenantId: 999, status: 'UNPAID' },
      ],
    },
  });

  assert.deepEqual(badges, {
    '/invoices': { count: 1, tone: 'rose' },
  });
});

test('checkout waiting roommate vote counts for roommates but not the contract holder who submitted it', () => {
  const sharedCheckout = {
    id: 50,
    type: 'CHECKOUT',
    tenantId: 201,
    contractId: 301,
    targetRoomId: 101,
    targetRoom: 'P.101',
    status: 'WAITING_ROOMMATES',
    roommateVotes: [],
  };

  const holderBadges = getSidebarBadges({
    role: 'TENANT',
    user: { id: 10, role: 'TENANT', fullName: 'Holder' },
    residency: {
      currentTenant: { id: 201, fullName: 'Holder' },
      activeContracts: [{ id: 301, roomId: 101, roomNumber: 'P.101', tenantId: 201, status: 'ACTIVE' }],
    },
    data: { roomRequests: [sharedCheckout] },
  });

  const roommateBadges = getSidebarBadges({
    role: 'TENANT',
    user: { id: 12, role: 'TENANT', fullName: 'Roommate' },
    residency: {
      currentTenant: { id: 202, fullName: 'Roommate' },
      activeContracts: [{ id: 301, roomId: 101, roomNumber: 'P.101', tenantId: 201, status: 'ACTIVE' }],
    },
    data: { roomRequests: [sharedCheckout] },
  });

  assert.equal(holderBadges['/'], undefined);
  assert.deepEqual(roommateBadges['/'], { count: 1, tone: 'purple' });
});
