import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLandlordsCommands } from './landlords.commands.js';

test('KYC rejection sends the rejected status and its reason', () => {
  const commands = createLandlordsCommands({ request: (...args) => args });

  assert.deepEqual(commands.verifyLandlordKyc(42, 'REJECTED', 'Ảnh cần chụp lại'), [
    'patch', '/auth/profiles/42', { kycStatus: 'REJECTED', rejectionReason: 'Ảnh cần chụp lại' }
  ]);
});
