import assert from 'node:assert/strict';
import { test } from 'node:test';
import { composeHouseAddress, parseHouseAddress } from './property.presentation.js';

test('composeHouseAddress joins non-empty detail, street, and district cleanly', () => {
  assert.equal(
    composeHouseAddress({
      detail: ' Số 12, Ngõ 45 ',
      street: ' Đường Xuân Thủy ',
      district: ' Quận Cầu Giấy ',
    }),
    'Số 12, Ngõ 45, Đường Xuân Thủy, Quận Cầu Giấy'
  );
  assert.equal(
    composeHouseAddress({ detail: '', street: 'Đường Láng', district: 'Quận Đống Đa' }),
    'Đường Láng, Quận Đống Đa'
  );
  assert.equal(composeHouseAddress(), '');
});

test('parseHouseAddress splits 3+, 2, 1, and empty address strings accurately', () => {
  assert.deepEqual(
    parseHouseAddress('Số 12, Ngõ 45, Đường Xuân Thủy, Quận Cầu Giấy'),
    { detail: 'Số 12, Ngõ 45', street: 'Đường Xuân Thủy', district: 'Quận Cầu Giấy' }
  );
  assert.deepEqual(
    parseHouseAddress('Đường Láng, Quận Đống Đa'),
    { detail: '', street: 'Đường Láng', district: 'Quận Đống Đa' }
  );
  assert.deepEqual(
    parseHouseAddress('Số 99 Tây Hồ'),
    { detail: 'Số 99 Tây Hồ', street: '', district: '' }
  );
  assert.deepEqual(
    parseHouseAddress('   '),
    { detail: '', street: '', district: '' }
  );
});
