import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findPendingCheckoutRequest } from './checkout.rules.js';

test('checkout request for same room number in another boarding house does not lock contract', () => {
  const requests = [
    { id: 14, type: 'CHECKOUT', contractId: 19, targetRoomId: 333, targetRoom: '101', status: 'APPROVED' },
    { id: 8, type: 'CHECKOUT', contractId: 3, targetRoomId: 103, targetRoom: '101', status: 'PENDING' },
  ];

  const matched = findPendingCheckoutRequest(requests, {
    contractId: 18,
    roomId: 332,
    roomNumber: '101',
  });
  assert.equal(matched, null);
});

test('open checkout request matching contractId returns the active request while closed ones do not', () => {
  const closed = [
    { id: 20, type: 'CHECKOUT', contractId: 18, targetRoomId: 332, targetRoom: '101', status: 'REJECTED' },
    { id: 21, type: 'CHECKOUT', contractId: 18, targetRoomId: 332, targetRoom: '101', status: 'CANCELLED' },
    { id: 22, type: 'CHECKOUT', contractId: 18, targetRoomId: 332, targetRoom: '101', status: 'COMPLETED' },
    { id: 23, type: 'CHECKOUT', contractId: 18, targetRoomId: 332, targetRoom: '101', status: 'SETTLED' },
  ];
  assert.equal(findPendingCheckoutRequest(closed, { contractId: 18, roomId: 332, roomNumber: '101' }), null);

  const active = { id: 24, type: 'CHECKOUT', contractId: 18, targetRoomId: 332, targetRoom: '101', status: 'PENDING' };
  const matched = findPendingCheckoutRequest([...closed, active], {
    contractId: 18,
    roomId: 332,
    roomNumber: '101',
  });
  assert.deepEqual(matched, active);
});
