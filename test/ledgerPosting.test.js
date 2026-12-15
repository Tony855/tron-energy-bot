'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { postBalanceEntry } = require('../src/ledger');

function micros(value) {
  const text = String(value);
  const negative = text.startsWith('-');
  const unsigned = negative ? text.slice(1) : text;
  const [whole, fraction = ''] = unsigned.split('.');
  const result = BigInt(whole) * 1000000n + BigInt((fraction + '000000').slice(0, 6));
  return negative ? -result : result;
}

function decimal(value) {
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const result = `${abs / 1000000n}.${(abs % 1000000n).toString().padStart(6, '0')}`;
  return negative ? `-${result}` : result;
}

function fakeConnection({ userId = 7, balance = '20.000000', existing = [] } = {}) {
  const state = {
    user: userId == null ? null : { id: userId, balance },
    balance: micros(balance),
    entries: existing.map(entry => ({ ...entry })),
    calls: [],
    nextId: 100
  };
  return {
    state,
    async execute(sql, params = []) {
      state.calls.push({ sql, params });
      if (sql.includes('SELECT id,balance FROM users WHERE id=? FOR UPDATE')) {
        return [state.user ? [{ id: state.user.id, balance: decimal(state.balance) }] : []];
      }
      if (sql.includes('FROM ledger_entries WHERE idempotency_key=? FOR UPDATE')) {
        return [state.entries.filter(entry => entry.idempotency_key === params[0])];
      }
      if (sql.startsWith('UPDATE users SET balance=balance-?')) {
        const debit = micros(params[0]);
        if (state.balance < debit) return [{ affectedRows: 0 }];
        state.balance -= debit;
        return [{ affectedRows: 1 }];
      }
      if (sql.startsWith('UPDATE users SET balance=balance+?')) {
        state.balance += micros(params[0]);
        return [{ affectedRows: 1 }];
      }
      if (sql.includes('SELECT CAST(balance AS CHAR) balance FROM users WHERE id=?')) {
        return [[{ balance: decimal(state.balance) }]];
      }
      if (sql.includes('INSERT INTO ledger_entries')) {
        const [entryUserId, entryType, amount, balanceAfter, referenceType, referenceId, idempotencyKey, note] = params;
        const entry = {
          id: state.nextId++, user_id: entryUserId, entry_type: entryType,
          amount, balance_after: balanceAfter, reference_type: referenceType,
          reference_id: referenceId, idempotency_key: idempotencyKey, note
        };
        state.entries.push(entry);
        return [{ insertId: entry.id }];
      }
      throw new Error(`Unexpected SQL in ledger test: ${sql}`);
    }
  };
}

const entry = overrides => ({
  userId: 7,
  delta: '5.250001',
  entryType: 'deposit',
  referenceType: 'recharge',
  referenceId: 42,
  idempotencyKey: 'deposit:42',
  ...overrides
});

test('ledger posting updates balance and inserts one exact ledger entry', async () => {
  const conn = fakeConnection();
  const result = await postBalanceEntry(conn, entry());
  assert.equal(result.posted, true);
  assert.equal(result.duplicate, false);
  assert.equal(result.balanceAfter, '25.250001');
  assert.equal(conn.state.entries.length, 1);
  assert.equal(conn.state.entries[0].amount, '5.250001');
  assert.equal(conn.state.entries[0].idempotency_key, 'deposit:42');
});

test('ledger posting rejects an unaffordable debit without inserting an entry', async () => {
  const conn = fakeConnection({ balance: '2.000000' });
  await assert.rejects(postBalanceEntry(conn, entry({ delta: '-2.000001', entryType: 'energy_order_debit' })), /余额不足/);
  assert.equal(conn.state.balance, 2000000n);
  assert.equal(conn.state.entries.length, 0);
});

test('ledger posting debits balance and records the resulting balance atomically in caller transaction', async () => {
  const conn = fakeConnection({ balance: '20.000000' });
  const result = await postBalanceEntry(conn, entry({ delta: '-3.125000', entryType: 'energy_order_debit', referenceType: 'energy_order' }));
  assert.equal(result.posted, true);
  assert.equal(result.balanceAfter, '16.875000');
  assert.equal(conn.state.entries[0].amount, '-3.125000');
  assert.equal(conn.state.entries[0].balance_after, '16.875000');
});

test('ledger posting treats an exact idempotency replay as a no-op', async () => {
  const prior = {
    id: 9, user_id: 7, amount: '5.250001', balance_after: '25.250001',
    entry_type: 'deposit', reference_type: 'recharge', reference_id: 42,
    idempotency_key: 'deposit:42'
  };
  const conn = fakeConnection({ balance: '25.250001', existing: [prior] });
  const result = await postBalanceEntry(conn, entry());
  assert.equal(result.posted, false);
  assert.equal(result.duplicate, true);
  assert.equal(result.ledgerId, 9);
  assert.equal(conn.state.balance, 25250001n);
  assert.equal(conn.state.entries.length, 1);
  assert.equal(conn.state.calls.some(call => call.sql.startsWith('UPDATE users SET balance=')), false);
});

test('ledger posting rejects reuse of an idempotency key for different financial data', async () => {
  const prior = {
    id: 9, user_id: 7, amount: '5.250001', balance_after: '25.250001',
    entry_type: 'deposit', reference_type: 'recharge', reference_id: 42,
    idempotency_key: 'deposit:42'
  };
  const conn = fakeConnection({ balance: '25.250001', existing: [prior] });
  await assert.rejects(postBalanceEntry(conn, entry({ delta: '5.250002' })), /幂等键已存在/);
  assert.equal(conn.state.balance, 25250001n);
  assert.equal(conn.state.entries.length, 1);
});

test('ledger posting rejects unknown entry and reference types before database access', async () => {
  const conn = fakeConnection();
  await assert.rejects(postBalanceEntry(conn, entry({ entryType: 'unknown' })), /无效账本类型/);
  await assert.rejects(postBalanceEntry(conn, entry({ referenceType: 'unknown' })), /无效业务引用类型/);
  assert.equal(conn.state.calls.length, 0);
});

test('ledger posting rejects missing users without writing balance or ledger', async () => {
  const conn = fakeConnection({ userId: null });
  await assert.rejects(postBalanceEntry(conn, entry()), /用户不存在/);
  assert.equal(conn.state.entries.length, 0);
});
