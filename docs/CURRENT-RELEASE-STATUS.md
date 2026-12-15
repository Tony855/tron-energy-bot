# Current release and architecture status

Last reconciled: 2026-12-15
Source of truth: `main`

## Release identity

- `VERSION`: 3.5.1
- `package.json.version`: 3.5.1
- These two version markers agree.
- V4 in `docs/V4-ARCHITECTURE-REFACTOR.md` describes the durable-event/queue architecture and schema migration foundation. It is not the product version number; the current application release remains 3.5.1.

## Runtime baseline

- Node.js: >=24 <27; CI matrix covers 24 and 26.
- Database CI matrix: MariaDB 11.4 and 11.8.
- Fresh installer: NodeSource Node.js 26.x.
- MySQL/MariaDB production upgrade status is not established by repository CI.

## V4 schema and upgrade implementation present on main

The current source includes:
- Additive `event_inbox`, `event_outbox`, and `background_jobs` tables.
- Expanded energy-order states including `submitting`, `submission_unknown`, and `cancelled`.
- A strict, idempotent `sql/migrate_v4_durable_queue.sql` migration.
- Fresh-install schema verification and existing-install migration verification.
- The fresh installer applies the V4 migration and checks the required tables/states before starting services.
- The existing-install upgrade script `upgrade-v3.5.sh` applies the V3.1/V3.3 compatibility migrations and then the V4 migration before swapping the staged release.

The README upgrade guidance was reconciled in PR #30: `upgrade-v3.5.sh` is the documented existing-install entrypoint, and `upgrade-v3.4.sh` is compatibility-only. Before an existing server is upgraded, confirm its actual deployed release, database state, configuration, backup and recovery plan. The script does not claim compatibility with every historical source release.

## Production boundary

Repository contents and CI do not prove that any production host has received the V4 migration. Treat production database migration status as unknown until checked on the target host. The V4 migration is additive; application-code rollback does not reverse it, and the queue tables must not be dropped as part of routine code rollback.

## Current operational limits

- No real energy supplier adapter is registered; energy fulfillment remains disabled/fail-closed.
- No automatic private-key signing is introduced.
- Automatic deposit credit remains disabled by default; chain evidence must be independently verified and reviewed under the configured policy.
- CI passing does not replace production backup/restore rehearsal, migration rehearsal against a sanitized snapshot, live provider integration, or operational acceptance.

## Follow-up order

1. [x] Reconcile historical README upgrade instructions and document the current upgrade entrypoint (PR #30; merged after 4/4 CI).
2. [ ] Run the ordered V3.1 → V3.3 → V4 upgrade against a sanitized, representative legacy MariaDB snapshot; verify repeat execution, interrupted-migration recovery, record preservation, and V4-compatible application rollback while retaining V4 tables. This is blocked until a sanitized snapshot is supplied.
3. [ ] Complete environment-level crash/restart, webhook replay/authentication, financial concurrency, Outbox outage, independent TRON reconciliation, and backup/restore evidence. Existing CI covers many code-level invariants; it does not replace staging evidence.
4. [ ] Keep real supplier integration and production financial automation disabled until a real adapter, supplier sandbox credentials, and independent acceptance evidence are available.
