# Sanitized legacy MariaDB snapshot intake guide

## Purpose

Prepare a representative database snapshot for the isolated existing-install migration rehearsal. The snapshot is test input only; it is not authorization to connect to or modify a production database.

The required migration sequence is V3.1 → V3.3 → V4. The goal is to validate the real historical schema shape, migration repeatability, interruption recovery, preservation of representative business records, and application compatibility with the additive V4 schema.

## 1. Source and provenance

Before export, record the following non-secret metadata:

- Source application release/version and, if known, deployed Git commit.
- MariaDB server version and storage engine details.
- Current schema/migration level, if known.
- Snapshot creation time in UTC.
- Whether the source is production, staging, or a restored copy.
- Approximate table/row counts for the business tables included.

Prefer creating the export from an access-controlled, isolated copy of the source database. Do not grant this workflow new production access. Do not include credentials or host-specific configuration.

## 2. Preserve schema and migration-relevant structure

The snapshot should retain the original DDL and representative data needed to exercise historical migrations:

- Table and column definitions, data types, defaults, nullability, character sets, and collations.
- Primary keys, unique indexes, ordinary indexes, and foreign keys.
- Relevant enum definitions and historical enum values.
- Representative rows and relationships for users, wallets, recharge orders, withdrawal orders, energy orders, and ledger entries.
- Existing timestamps, statuses, amount precision, and relationship cardinality needed to reproduce migration edge cases.

Do not simplify or manually modernize the schema before export. Do not remove indexes or constraints to make import easier. If a table must be omitted for privacy, document the omission and why it does not invalidate the intended migration checks.

## 3. Redact data consistently

Perform redaction on the isolated copy before producing the export. Use deterministic, relationship-preserving substitutions so repeated references to the same value remain equal across all tables.

- Replace Telegram/user identifiers and usernames with synthetic values.
- Replace wallet addresses with synthetic test values, consistently across wallet, order, proof, and ledger-related columns.
- Replace transaction hashes with synthetic 64-character hexadecimal values, consistently wherever the same hash is referenced.
- Replace personal text, contact details, free-form notes, and external account identifiers.
- Preserve numeric amount values, decimal precision, statuses, timestamps, row relationships, and duplicate/uniqueness patterns when those are necessary for migration validation.

Do not upload real private keys, seed phrases, bot tokens, API keys, database passwords, webhook secrets, session cookies, age identities, TLS private keys, SSH keys, or any `.env` file. Remove unrelated application logs and host configuration.

If a value cannot be safely redacted while preserving the migration invariant, omit that record and document the resulting coverage gap rather than exposing the original value.

## 4. Export and protect the artifact

- Export schema and data from the isolated, redacted copy using a consistent MariaDB-compatible dump.
- Include triggers, routines, or events only if they exist in the source and are required to reproduce the schema behavior; document them.
- Compress the dump and encrypt it for transfer using an agreed secure channel.
- Keep the encryption identity/private key separate from the snapshot. Never put the decryption key in the same archive or message.
- Generate and provide a SHA-256 checksum for the encrypted artifact.
- Do not upload an unencrypted dump to a public repository, issue, pull request, or public file host.

Suggested artifact forms are `.sql.gz.age` or an equivalently encrypted `.sql.gz`. Confirm the recipient can decrypt the file before transfer.

## 5. Required companion manifest

Provide a small text manifest containing only non-secret metadata:

| Field | Required value |
|---|---|
| Source app version / commit | Exact value or explicitly unknown |
| MariaDB version | Exact value |
| Schema/migration level | Exact value or explicitly unknown |
| Snapshot timestamp | UTC |
| Source environment | Production copy / staging / restored copy |
| Included tables | List |
| Omitted tables | List and reason |
| Redaction method | Brief description |
| Encrypted artifact SHA-256 | Exact checksum |
| Approximate row counts | Users, wallets, recharge, withdrawal, energy orders, ledger |

Do not put passwords, credentials, key material, or original customer identifiers in the manifest.

## 6. Acceptance workflow after receipt

The snapshot will be handled only in an isolated disposable MariaDB environment:

1. Verify the encrypted artifact checksum and decrypt it using separately supplied recovery material.
2. Restore to a newly created isolated database; never point the test at a production database.
3. Record MariaDB version, schema shape, indexes, foreign keys, enum values, and representative row counts before migration.
4. Run V3.1, then V3.3, then V4 in the documented order.
5. Repeat the migration sequence where applicable and verify idempotent completion.
6. Exercise interrupted-migration recovery in a disposable copy.
7. Compare before/after representative rows and relationships, including wallet ownership, recharge orders, withdrawal records, energy orders, and ledger entries.
8. Test only an application build explicitly verified as V4-schema-compatible for application rollback. Preserve V4 tables and enum values.
9. Retain sanitized logs, schema diffs, row-count comparisons, test results, and the exact source/target versions as the evidence bundle.

A successful run against a synthetic fixture is useful regression evidence but does not replace this representative-snapshot rehearsal. No production deployment, live database mutation, chain transaction, or supplier request is part of this workflow.

## 7. Stop conditions

Stop and request a corrected artifact if:

- The artifact is not encrypted or its checksum does not match.
- Secrets, private keys, seed phrases, or direct personal identifiers remain.
- The source MariaDB version or application version is missing and cannot be established.
- Required DDL, indexes, foreign keys, enum values, or representative relationships were stripped.
- The snapshot cannot be restored without changing its schema.
- Redaction breaks referential integrity or unique-key behavior needed by the migration tests.

Do not infer a clean migration result from an incomplete snapshot.
