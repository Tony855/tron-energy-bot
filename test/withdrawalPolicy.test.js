'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { toMicros, limitMicros, validateWithdrawalAmount, validatePendingCount, validateDailyTotal } = require('../src/withdrawalPolicy');

test('converts decimal amounts exactly without floating point', () => {
  assert.equal(toMicros('12.345678'), 12345678n);
  assert.equal(toMicros('0.000001'), 1n);
});
test('rejects malformed or over-precision amounts', () => {
  assert.throws(() => toMicros('1.0000001'));
  assert.throws(() => toMicros('-1'));
  assert.throws(() => toMicros('1e3'));
});
test('applies minimum and configured maximum per withdrawal', () => {
  assert.throws(() => validateWithdrawalAmount('4.99', { WITHDRAWAL_MINIMUM: '5' }), /最低提现/);
  assert.throws(() => validateWithdrawalAmount('100.01', { WITHDRAWAL_MINIMUM: '5', WITHDRAWAL_MAXIMUM: '100' }), /单笔提现/);
  assert.equal(validateWithdrawalAmount('100', { WITHDRAWAL_MINIMUM: '5', WITHDRAWAL_MAXIMUM: '100' }), 100000000n);
});
test('rejects negative, malformed and zero minimum configuration', () => {
  for (const value of ['-1', 'abc', '0', '1e2', '1.0000001']) {
    assert.throws(() => validateWithdrawalAmount('10', { WITHDRAWAL_MINIMUM: value }), /WITHDRAWAL_MINIMUM/);
  }
});
test('optional amount limits allow only zero or positive valid decimals', () => {
  assert.equal(limitMicros('0', 'MAX'), 0n);
  assert.equal(limitMicros(undefined, 'MAX'), 0n);
  assert.throws(() => limitMicros('-1', 'MAX'), /MAX/);
  assert.throws(() => limitMicros('invalid', 'MAX'), /MAX/);
});
test('enforces pending-request cap only when configured', () => {
  assert.throws(() => validatePendingCount(2, { WITHDRAWAL_MAX_PENDING: '2' }), /上限/);
  assert.doesNotThrow(() => validatePendingCount(200, { WITHDRAWAL_MAX_PENDING: '0' }));
  assert.throws(() => validatePendingCount(0, { WITHDRAWAL_MAX_PENDING: '-1' }), /配置无效/);
  assert.throws(() => validatePendingCount(0, { WITHDRAWAL_MAX_PENDING: '2x' }), /配置无效/);
});
test('enforces daily sum using exact micro-units', () => {
  assert.throws(() => validateDailyTotal('9.999999', '0.000002', { WITHDRAWAL_DAILY_LIMIT: '10' }), /今日提现/);
  assert.doesNotThrow(() => validateDailyTotal('9.999999', '0.000001', { WITHDRAWAL_DAILY_LIMIT: '10' }));
  assert.throws(() => validateDailyTotal('0', '1', { WITHDRAWAL_DAILY_LIMIT: '-100' }), /WITHDRAWAL_DAILY_LIMIT/);
});
