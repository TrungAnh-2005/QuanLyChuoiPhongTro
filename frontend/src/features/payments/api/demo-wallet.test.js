import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDemoWallet } from './demo-wallet.js';

test('demo top-ups survive reopening, stay scoped to the tenant, and only credit once', () => {
  const entries = new Map();
  const storage = { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value) };
  const wallet = createDemoWallet(storage, 7);
  const otherTenant = createDemoWallet(storage, 8);

  const entry = wallet.create(150000);
  assert.equal(entry.status, 'PENDING');
  assert.equal(wallet.summary().balance, 0);
  assert.equal(createDemoWallet(storage, 7).summary().topUps[0].id, entry.id);
  assert.throws(() => otherTenant.check(entry.id), /Không tìm thấy/);

  assert.equal(wallet.check(entry.id).status, 'CONFIRMED');
  wallet.check(entry.id);
  assert.equal(wallet.summary().balance, 150000);
  assert.equal(otherTenant.summary().balance, 0);
});
