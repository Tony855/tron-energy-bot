'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { getConfirmedTrc20Transfer } = require('../src/tron');

function response(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() { return payload; }
  };
}

async function withFetchStub(handler, run) {
  const original = global.fetch;
  global.fetch = handler;
  try { return await run(); }
  finally { global.fetch = original; }
}

test('confirmed TRC20 lookup returns only Transfer events for the successful requested transaction', async () => {
  const txHash = 'ab'.repeat(32);
  const calls = [];
  const events = [
    {
      event_name: 'Transfer', transaction_id: txHash, event_index: 5,
      contract_address: 'TUsdtContract',
      result: { from: 'TSender', to: 'TReceiver', value: '1250000' },
      token_info: { decimals: 6 }, block_timestamp: 1790000000000
    },
    {
      event_name: 'Approval', transaction_id: txHash, event_index: 6,
      contract_address: 'TUsdtContract', result: { value: '999' }
    },
    {
      event_name: 'Transfer', transaction_id: 'cd'.repeat(32), event_index: 7,
      contract_address: 'TUsdtContract',
      result: { from: 'TSender', to: 'TReceiver', value: '9999999' }
    },
    {
      event_name: 'Transfer', transaction_id: txHash, event_index: 8,
      contract_address: 'TUsdtContract'
    }
  ];
  await withFetchStub(async (url, options = {}) => {
    calls.push({ url: String(url), options });
    if (String(url).endsWith('/wallet/gettransactioninfobyid')) {
      assert.equal(options.method, 'POST');
      assert.equal(JSON.parse(options.body).value, txHash);
      return response({ id: txHash, receipt: { result: 'SUCCESS' } });
    }
    assert.match(String(url), /only_confirmed=true/);
    assert.match(String(url), new RegExp(txHash));
    return response({ data: events });
  }, async () => {
    const transfers = await getConfirmedTrc20Transfer(txHash.toUpperCase());
    assert.equal(transfers.length, 1);
    assert.deepEqual(transfers[0], {
      txHash, eventIndex: 5, contract: 'TUsdtContract',
      from: 'TSender', to: 'TReceiver', rawAmount: '1250000',
      decimals: 6, blockTimestamp: 1790000000000,
      confirmed: true, receiptResult: 'SUCCESS'
    });
  });
  assert.equal(calls.length, 2);
});

test('confirmed TRC20 lookup rejects a failed transaction receipt', async () => {
  const txHash = '12'.repeat(32);
  await withFetchStub(async url => {
    if (String(url).endsWith('/wallet/gettransactioninfobyid')) {
      return response({ id: txHash, receipt: { result: 'REVERT' } });
    }
    return response({ data: [] });
  }, async () => {
    await assert.rejects(getConfirmedTrc20Transfer(txHash), /尚未成功确认/);
  });
});

test('confirmed TRC20 lookup rejects a missing transaction and absent Transfer events', async t => {
  const txHash = '34'.repeat(32);
  await t.test('missing transaction id', async () => {
    await withFetchStub(async url => {
      if (String(url).endsWith('/wallet/gettransactioninfobyid')) return response({});
      return response({ data: [] });
    }, async () => {
      await assert.rejects(getConfirmedTrc20Transfer(txHash), /未找到该交易/);
    });
  });
  await t.test('no matching confirmed Transfer event', async () => {
    await withFetchStub(async url => {
      if (String(url).endsWith('/wallet/gettransactioninfobyid')) {
        return response({ id: txHash, receipt: { result: 'SUCCESS' } });
      }
      return response({ data: [{ event_name: 'Approval', transaction_id: txHash, contract_address: 'TContract', result: {} }] });
    }, async () => {
      await assert.rejects(getConfirmedTrc20Transfer(txHash), /未找到该交易的已确认 TRC20 Transfer 事件/);
    });
  });
});

test('confirmed TRC20 lookup rejects malformed transaction hashes before network access', async () => {
  let calls = 0;
  await withFetchStub(async () => { calls += 1; return response({}); }, async () => {
    await assert.rejects(getConfirmedTrc20Transfer('not-a-transaction-hash'), /无效 TRON 交易哈希/);
  });
  assert.equal(calls, 0);
});
