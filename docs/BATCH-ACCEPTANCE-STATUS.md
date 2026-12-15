# Batch acceptance status — 2026-12-15

Last reconciled against `main` at `e688526ed272a869563a6acc5045887d3b1e79fd`.

This register separates repository/CI evidence from environment-dependent release evidence. A green GitHub Actions matrix is not a production deployment approval.

| Workstream | Status | Evidence / remaining gate |
|---|---|---|
| 1. TRON historical backfill concurrency | Implemented in PR #10 | Per-wallet/date-range MariaDB advisory lock, explicit already_running result, lock release tests; staging process-kill/resume rehearsal remains required. |
| 2. Worker lease fencing | Implemented in PR #9 and PR #10 | Lease renewal and token/expiry-fenced Inbox transitions; staging multi-worker crash/reclaim and duplicate-side-effect rehearsal remains required. |
| 3. Express 5 migration | Implemented on main; repository CI passed | `package.json` pins the Express 5.3 line and the current main commit passed Node 24/26 × MariaDB 11.4/11.8 (workflow run 49518742628, 4/4). Staging HTTP, Socket.IO, authentication, webhook, and outage/restart smoke evidence is still required. |
| 4. MariaDB migration and application rollback | Blocked — representative snapshot required | Need a sanitized, representative legacy MariaDB snapshot, target DB version, isolated restore, ordered V3.1 → V3.3 → V4 rehearsal, repeat/interruption checks, data-preservation proof, and V4-compatible application rollback evidence. |
| 5. Independent live TRON reconciliation | Blocked — chain evidence required | Need an approved independent full-node/explorer data source and a bounded transaction/wallet range; reconcile contract, exact Base58Check addresses, raw amounts, receipt status, finality, and local ledger. |
| 6. Supplier sandbox acceptance | Blocked — supplier access required | Need a real supplier sandbox endpoint/account and credentials; prove quote expiry, stable idempotency, timeout-to-submission_unknown, acceptance/fulfillment, cancellation/refund, and supplier/local reconciliation. |
| 7. Production-like load and final security approval | Blocked — staging/SLO evidence required | Need a synthetic staging dataset, target hardware, agreed p95/p99/throughput/queue-drain SLOs, concurrency/load run, ledger reconciliation, dependency/security review, and human sign-off. |

## Mandatory evidence packages

### 4. MariaDB migration and application rollback
- Record source and target MariaDB versions, schema/migration level, source application release, target release SHA, Node version, and service unit checksum.
- Verify an encrypted backup, off-host checksum, and isolated restore using separately secured recovery material.
- Run additive migration on an isolated production-like copy; capture before/after table, index, enum, and representative row checks.
- Apply the same migrations again and prove the second run is safe.
- Exercise interruption/restart recovery and prove existing user, wallet, recharge, withdrawal, energy-order, and ledger records are preserved.
- Roll back only the application binary to a version explicitly verified against the additive V4 schema. Do not drop V4 tables or restore over live production as an automatic rollback.
- Record write freeze, reconciliation scope, and two-person approval for any disaster-recovery restore.

### 5. Independent TRON reconciliation
- Use a chain data source independent of the application's own indexed transaction table.
- Compare transaction hash and event index, network, configured TRC20 contract, exact case-sensitive Base58Check source/destination, raw token amount/decimals, successful receipt, and required confirmation/finality.
- Reconcile missing local rows, unexpected local rows, duplicate event identities, pending recharge orders, credits, and ledger entries.
- Export bounded/paginated evidence; a truncated local audit is not a clean reconciliation.

### 6. Supplier sandbox
- Use synthetic users and sandbox funds only.
- Preserve supplier request/response correlation IDs with secrets redacted.
- Prove ambiguous submission timeout is reconciled before any retry; do not blindly resubmit.
- Verify completion only from supplier fulfillment proof and refunds only through idempotent compensating ledger entries.
- Keep supplier execution disabled if any evidence is missing.

### 7. Load and security acceptance
- Test duplicate webhook bursts, concurrent job claims, simultaneous backfills, Outbox dispatch, ledger debit/refund contention, worker crash/restart, and transport outage recovery.
- Capture p50/p95/p99, throughput, DB pool saturation, lock waits/deadlocks, queue age/depth, retry/dead-letter counts, CPU/memory/disk, and ledger invariants.
- Set target SLOs before running; do not invent throughput targets from CI results.
- Obtain human security approval and document unresolved findings and risk owners.

## Release rule

Items 4–7 remain blocked until evidence is attached from the actual staging/production-like environment and the authorized external services. Keep automatic supplier execution disabled and do not mark the project production-ready solely because repository CI is green.
