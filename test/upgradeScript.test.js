'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const script = fs.readFileSync(new URL('../upgrade-v3.4.sh', `file://${__filename}`).pathname, 'utf8');

test('upgrade stops the legacy service before V4 migration and swaps only after migration', () => {
  const migration = script.indexOf('node scripts/apply-v4-migration.js');
  const migration = script.indexOf('node scripts/apply-v4-migration.js');
  const migrationAttempt = script.indexOf('V4_MIGRATION_ATTEMPTED=1');
  const stop = script.indexOf('systemctl stop "$SERVICE_NAME"', migrationAttempt);
  const swap = script.indexOf('mv "$APP_DIR" "$PREVIOUS"');
  assert.ok(migration >= 0, 'V4 migration must be present');
  assert.ok(migrationAttempt >= 0 && stop > migrationAttempt && stop < migration,
    'legacy service must stop before V4 migration');
  assert.ok(swap > migration, 'release swap must occur after V4 migration');
});

test('upgrade requires an encrypted backup and integrity verification before migration', () => {
  const backup = script.indexOf('./scripts/backup.sh');
  const verify = script.indexOf('./scripts/verify-backup.sh "$LATEST"');
  const migration = script.indexOf('node scripts/apply-v4-migration.js');
  assert.ok(backup >= 0 && verify > backup && migration > verify);
});

test('upgrade retains previous release and never attempts destructive database rollback', () => {
  assert.match(script, /Previous release retained/);
  assert.doesNotMatch(script, /DROP DATABASE|DROP TABLE|MODIFY COLUMN status ENUM\('pending_provider','processing'/);
});


test('upgrade runs the complete V3.1, V3.3, and V4 migration chain after backup verification', () => {
  const backupVerified = script.indexOf('./scripts/verify-backup.sh "$LATEST"');
  const v31 = script.indexOf('node scripts/migrate-v3.1.js');
  const v33 = script.indexOf('node scripts/migrate-v3.3.js');
  const v4 = script.indexOf('node scripts/apply-v4-migration.js');
  const migrationAttempt = script.indexOf('V4_MIGRATION_ATTEMPTED=1');
  const stop = script.indexOf('systemctl stop "$SERVICE_NAME"', migrationAttempt);
  assert.ok(backupVerified >= 0 && v31 > backupVerified);
  assert.ok(v33 > v31 && migrationAttempt > v33 && stop > migrationAttempt && v4 > stop);
});


test('upgrade handles INT and TERM while V4 migration may be partially committed', () => {
  assert.match(script, /trap 'exit 130' INT/);
  assert.match(script, /trap 'exit 143' TERM/);
  assert.match(script, /trap 'upgrade_failed' EXIT/);
  assert.match(script, /if \(\( V4_MIGRATION_ATTEMPTED == 1 \)\); then[\s\S]*?systemctl stop "\$SERVICE_NAME"/);
});
