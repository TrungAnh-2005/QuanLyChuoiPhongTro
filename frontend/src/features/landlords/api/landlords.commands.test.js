import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLandlordsCommands } from './landlords.commands.js';

test('KYC rejection sends the rejected status and its reason', () => {
  const commands = createLandlordsCommands({ request: (...args) => args });

  assert.deepEqual(commands.verifyLandlordKyc(42, 'REJECTED', 'Ảnh cần chụp lại'), [
    'patch', '/auth/profiles/42', { kycStatus: 'REJECTED', rejectionReason: 'Ảnh cần chụp lại' }
  ]);
});

test('createLandlord provides a default password when omitted and keeps explicit password', () => {
  const commands = createLandlordsCommands({ request: (...args) => args });

  assert.deepEqual(commands.createLandlord({ username: 'chutro1', email: 'c1@rental.vn', fullName: 'Chu Tro 1' }), [
    'post',
    '/auth/accounts',
    { username: 'chutro1', email: 'c1@rental.vn', fullName: 'Chu Tro 1', password: 'Staff@123456', role: 'STAFF' }
  ]);

  assert.deepEqual(
    commands.createLandlord({ username: 'chutro2', email: 'c2@rental.vn', fullName: 'Chu Tro 2', password: 'CustomPass99' }),
    [
      'post',
      '/auth/accounts',
      { username: 'chutro2', email: 'c2@rental.vn', fullName: 'Chu Tro 2', password: 'CustomPass99', role: 'STAFF' }
    ]
  );
});
