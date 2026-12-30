'use strict';

// Decimal-safe policy helpers. Amounts are represented in integer micro-USDT.
function toMicros(value) {
  const s = String(value ?? '').trim();
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,6})?$/.test(s)) throw new Error('金额格式无效，最多 6 位小数');
  const [whole, fraction = ''] = s.split('.');
  return BigInt(whole) * 1000000n + BigInt((fraction + '000000').slice(0, 6));
}

function limitMicros(value, name, { allowZero = true } = {}) {
  if (value == null || String(value).trim() === '') {
    if (allowZero) return 0n;
    throw new Error(`${name} 配置无效`);
  }
  let parsed;
  try { parsed = toMicros(String(value)); }
  catch { throw new Error(`${name} 配置无效`); }
  if (parsed < 0n || (!allowZero && parsed === 0n)) throw new Error(`${name} 配置无效`);
  return parsed;
}

function validateWithdrawalAmount(amount, env = process.env) {
  const amountMicros = toMicros(amount);
  if (amountMicros <= 0n) throw new Error('提现金额必须大于 0');
  const minimumValue = env.WITHDRAWAL_MINIMUM == null || String(env.WITHDRAWAL_MINIMUM).trim() === '' ? '5' : env.WITHDRAWAL_MINIMUM;
  const minimum = limitMicros(minimumValue, 'WITHDRAWAL_MINIMUM', { allowZero: false });
  const maximum = limitMicros(env.WITHDRAWAL_MAXIMUM, 'WITHDRAWAL_MAXIMUM');
  if (amountMicros < minimum) throw new Error(`最低提现金额为 ${minimumValue} USDT`);
  if (maximum > 0n && amountMicros > maximum) throw new Error(`单笔提现不能超过 ${env.WITHDRAWAL_MAXIMUM} USDT`);
  return amountMicros;
}

function validatePendingCount(count, env = process.env) {
  const raw = env.WITHDRAWAL_MAX_PENDING == null || String(env.WITHDRAWAL_MAX_PENDING).trim() === '' ? '0' : String(env.WITHDRAWAL_MAX_PENDING).trim();
  if (!/^(?:0|[1-9]\d*)$/.test(raw)) throw new Error('WITHDRAWAL_MAX_PENDING 配置无效');
  const max = Number(raw);
  if (!Number.isSafeInteger(max)) throw new Error('WITHDRAWAL_MAX_PENDING 配置无效');
  const pending = Number(count);
  if (!Number.isSafeInteger(pending) || pending < 0) throw new Error('待处理提现数量无效');
  if (max > 0 && pending >= max) throw new Error(`待处理提现单已达到上限（${max} 笔），请等待管理员处理`);
}

function validateDailyTotal(currentTotal, amount, env = process.env) {
  const limit = limitMicros(env.WITHDRAWAL_DAILY_LIMIT, 'WITHDRAWAL_DAILY_LIMIT');
  if (limit === 0n) return;
  if (toMicros(currentTotal) + toMicros(amount) > limit) {
    throw new Error(`今日提现申请总额超过限额 ${env.WITHDRAWAL_DAILY_LIMIT} USDT`);
  }
}

module.exports = { toMicros, limitMicros, validateWithdrawalAmount, validatePendingCount, validateDailyTotal };
