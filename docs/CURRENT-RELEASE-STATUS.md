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

The historical README sections describing V2.9→V3.0 and earlier V3.x upgrades are historical notes, not a current upgrade recommendation. Before an existing server is upgraded, confirm its actual deployed release, database state, configuration, backup and recovery plan. Do not run an upgrade script merely because its filename looks close to the installed version.

## Production boundary

Repository contents and CI do not prove that any production host has received the V4 migration. Treat production database migration status as unknown until checked on the target host. The V4 migration is additive; application-code rollback does not reverse it, and the queue tables must not be dropped as part of routine code rollback.

## Current operational limits

- No real energy supplier adapter is registered; energy fulfillment remains disabled/fail-closed.
- No automatic private-key signing is introduced.
- Automatic deposit credit remains disabled by default; chain evidence must be independently verified and reviewed under the configured policy.
- CI passing does not replace production backup/restore rehearsal, migration rehearsal against a sanitized snapshot, live provider integration, or operational acceptance.

## Follow-up order

1. Reconcile and correct the historical README upgrade instructions and script naming in a dedicated, compatibility-tested change.
2. Add deployment-level migration rehearsal against a sanitized V3 database snapshot and verify application rollback compatibility while retaining V4 tables.
3. Complete worker crash/restart, webhook replay/authentication, financial concurrency, and Outbox failure-injection acceptance where gaps remain.
4. Keep real supplier integration and production financial automation disabled until credentials, provider sandbox acceptance, and live verification are available.
