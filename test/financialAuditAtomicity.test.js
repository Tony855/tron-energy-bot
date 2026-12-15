const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = name => fs.readFileSync(path.join(__dirname, '..', 'src', name), 'utf8');

test('recharge review audit is part of the ledger transaction, including repeated reviews', () => {
  const ledger = read('ledger.js');
  assert.match(ledger, /async function creditRecharge\(rechargeId, reviewer = 'system', auditInTransaction = null\)/);
  assert.match(ledger, /if \(auditInTransaction\) await auditInTransaction\(conn, result\);[\s\S]*?await conn\.commit\(\);/);
  assert.match(ledger, /already_processed[\s\S]*?auditInTransaction\(conn, result\)/);
});

test('admin recharge and withdrawal audit records are written before transaction commit', () => {
  const web = read('web.js');
  assert.match(web, /async function audit\([\s\S]*?executor = query\)/);
  assert.match(web, /creditRecharge\([\s\S]*?audit\(req\.admin\.username, 'approve_recharge'[\s\S]*?conn\.execute\.bind\(conn\)/);
  assert.match(web, /'reject_recharge'[\s\S]*?conn\.execute\.bind\(conn\)[\s\S]*?await conn\.commit\(\)/);
  assert.match(web, /'withdrawal_approved'[\s\S]*?conn\.execute\.bind\(conn\)[\s\S]*?await conn\.commit\(\)/);
  assert.match(web, /'withdrawal_rejected'[\s\S]*?conn\.execute\.bind\(conn\)[\s\S]*?await conn\.commit\(\)/);
});
