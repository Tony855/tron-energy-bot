'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createOutbox } = require('../src/outbox');

test('outbox requires a database pool and validates claim contracts', async () => {
  assert.throws(() => createOutbox(), /pool is required/);
  let calls = 0;
  const pool = {
    async execute() {
      calls += 1;
      return [{ affectedRows: 0 }, []];
    }
  };
  const outbox = createOutbox({ pool });
  await assert.rejects(outbox.claim('../invalid'), /Invalid event type/);
  await assert.rejects(outbox.claim('telegram.send', 0), /leaseSeconds/);
  await assert.rejects(outbox.claim('telegram.send', 4), /leaseSeconds/);
  await assert.rejects(outbox.claim('telegram.send', 3601), /leaseSeconds/);
  await assert.rejects(outbox.claim('telegram.send', 5.5), /leaseSeconds/);
  assert.equal(calls, 0);
  assert.equal(await outbox.claim('telegram.send', 5), null);
  assert.equal(calls, 2);
});

test('outbox renews only a still-live lease owned by the current token', async () => {
  const calls = [];
  const pool = { async execute(sql, params) { calls.push({ sql, params }); return [{ affectedRows: 1 }]; } };
  const outbox = createOutbox({ pool });
  assert.equal(await outbox.renew({ id: 11, leaseToken: 'outbox-lease', leaseSeconds: 75 }), true);
  assert.match(calls[0].sql, /lease_expires_at>UTC_TIMESTAMP/);
  assert.deepEqual(calls[0].params, [75, 11, 'outbox-lease']);
});


test('outbox claim retries MariaDB deadlocks and lock wait timeouts with bounded backoff', async () => {
  const calls = [];
  const delays = [];
  let attempt = 0;
  const pool = {
    async execute(sql, params) {
      calls.push({ sql, params });
      attempt++;
      if (attempt === 1 || attempt === 3) {
        const error = new Error('transient database contention');
        error.code = attempt === 1 ? 'ER_LOCK_DEADLOCK' : 'ER_LOCK_WAIT_TIMEOUT';
        throw error;
      }
      return [{ affectedRows: 0 }, []];
    }
  };
  const outbox = createOutbox({ pool, sleep: async ms => { delays.push(ms); } });
  assert.equal(await outbox.claim('telegram.send', 5), null);
  assert.deepEqual(delays, [10, 10]);
  assert.equal(calls.length, 4);
  assert.match(calls[0].sql, /status='dead'/);
  assert.match(calls[1].sql, /status='dead'/);
  assert.match(calls[2].sql, /status='processing'/);
  assert.match(calls[3].sql, /status='processing'/);
});

test('outbox claim retries SQLSTATE 40001 serialization failures', async () => {
  const delays = [];
  let calls = 0;
  const pool = {
    async execute() {
      calls++;
      if (calls === 1) {
        const error = new Error('serialization failure');
        error.sqlState = '40001';
        throw error;
      }
      return [{ affectedRows: 0 }, []];
    }
  };
  const outbox = createOutbox({ pool, sleep: async ms => { delays.push(ms); } });
  assert.equal(await outbox.claim('telegram.send'), null);
  assert.equal(calls, 3);
  assert.deepEqual(delays, [10]);
});

test('outbox claim does not retry permanent database errors', async () => {
  let calls = 0;
  const pool = {
    async execute() {
      calls++;
      const error = new Error('invalid SQL');
      error.code = 'ER_PARSE_ERROR';
      throw error;
    }
  };
  const outbox = createOutbox({ pool, sleep: async () => assert.fail('must not sleep') });
  await assert.rejects(outbox.claim('telegram.send'), { code: 'ER_PARSE_ERROR' });
  assert.equal(calls, 1);
});

test('outbox claim stops after four transient database attempts', async () => {
  const delays = [];
  let calls = 0;
  const pool = {
    async execute() {
      calls++;
      const error = new Error('deadlock');
      error.code = 'ER_LOCK_DEADLOCK';
      throw error;
    }
  };
  const outbox = createOutbox({ pool, sleep: async ms => { delays.push(ms); } });
  await assert.rejects(outbox.claim('telegram.send'), { code: 'ER_LOCK_DEADLOCK' });
  assert.equal(calls, 4);
  assert.deepEqual(delays, [10, 20, 40]);
});
