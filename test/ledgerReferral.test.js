const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parseReferralPercent, calculateReferralCommissionMicros } = require('../src/ledger');

const src = fs.readFileSync(path.join(__dirname, '../src/ledger.js'), 'utf8');

test('referral calculation uses exact configured four-decimal percentage precision', () => {
  assert.match(src, /calculateReferralCommissionMicros\(amtMicros, pctScaled\)/);
  assert.doesNotMatch(src, /Math\.round\(percent \* 100\)/);
});

test('referral percentage parser accepts only positive decimal percentages up to 100', () => {
  assert.equal(parseReferralPercent('3'), 30000n);
  assert.equal(parseReferralPercent('3.25'), 32500n);
  assert.equal(parseReferralPercent('3.2555'), 32555n);
  assert.equal(parseReferralPercent('100.0000'), 1000000n);
  for (const value of ['0', '0.0000', '-1', '101', '1e2', '3.12345', 'abc', '']) {
    assert.equal(parseReferralPercent(value), null, value);
  }
});

test('referral commission floors exactly at six-decimal token precision', () => {
  assert.equal(calculateReferralCommissionMicros(100_000_000n, 30000n), 3_000_000n);
  assert.equal(calculateReferralCommissionMicros(100_000_000n, 32555n), 3_255_500n);
  assert.equal(calculateReferralCommissionMicros(1n, 30000n), 0n);
  assert.equal(
    calculateReferralCommissionMicros(123456789123456n, 30000n),
    3703703673703n
  );
});

test('referral commission rejects invalid numeric inputs', () => {
  assert.throws(() => calculateReferralCommissionMicros(-1n, 30000n), /Invalid referral/);
  assert.throws(() => calculateReferralCommissionMicros(1n, 1000001n), /Invalid referral/);
});

test('microsToDecimal outputs fixed six-decimal strings', () => {
  const m = src.match(/function microsToDecimal\(m\) \{[\s\S]*?\n\}/);
  assert.ok(m, 'microsToDecimal not found');
  const fn = eval('(' + m[0] + ')');
  assert.equal(fn(0n), '0.000000');
  assert.equal(fn(1n), '0.000001');
  assert.equal(fn(1000000n), '1.000000');
  assert.equal(fn(1234567n), '1.234567');
  assert.equal(fn(-1n), '-0.000001');
  assert.equal(fn(370370367370369468n), '370370367370.369468');
});
