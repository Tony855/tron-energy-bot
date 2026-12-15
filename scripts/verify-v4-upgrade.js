'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const mysql = require('mysql2/promise');

function replaceRequired(source, search, replacement, marker) {
  if (!source.includes(search)) throw new Error('LEGACY_FIXTURE_TRANSFORM_FAILED:' + marker);
  return source.replace(search, replacement);
}

async function runLegacyMigration(scriptName, env) {
  execFileSync(process.execPath, [path.join(__dirname, scriptName)], {
    cwd: path.join(__dirname, '..'),
    env,
    stdio: 'inherit'
  });
}

async function main() {
  const database = 'tron_energy_upgrade_test';
  const connection = await mysql.createConnection({
    host: process.env.INSTALL_TEST_DB_HOST || '127.0.0.1',
    port: Number(process.env.INSTALL_TEST_DB_PORT || 3306),
    user: process.env.INSTALL_TEST_DB_USER || 'root',
    password: process.env.INSTALL_TEST_DB_PASSWORD || 'root',
    multipleStatements: true,
    connectTimeout: 10000
  });

  try {
    await connection.query('DROP DATABASE IF EXISTS `' + database + '`');
    await connection.query('CREATE DATABASE `' + database + '` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');

    const root = path.join(__dirname, '..');
    const schemaPath = path.join(root, 'sql', 'schema.sql');
    const migrationPath = path.join(root, 'sql', 'migrate_v4_durable_queue.sql');
    const legacyEnum = "ENUM('pending_provider','processing','completed','failed','refunded')";
    const v4Enum = "ENUM('pending_provider','submitting','submission_unknown','processing','completed','failed','refunded','cancelled')";

    // Reconstruct the pre-V3.1/V3.3/V4 schema shape from the canonical schema.
    // This deliberately removes the later wallet cursor/ownership changes and
    // restores the old global wallet uniqueness and single-column FK.
    let schema = fs.readFileSync(schemaPath, 'utf8')
      .replace(/^CREATE DATABASE IF NOT EXISTS tron_energy\\b/m, 'CREATE DATABASE IF NOT EXISTS ' + database)
      .replace(/^USE tron_energy;/m, 'USE ' + database + ';');

    for (const column of [
      '  scan_from_timestamp BIGINT NULL,\\n',
      '  trc20_cursor VARCHAR(512) NULL,\\n',
      '  trx_cursor VARCHAR(512) NULL,\\n'
    ]) {
      schema = replaceRequired(schema, column, '', 'remove_v3_1_column');
    }

    schema = replaceRequired(
      schema,
      '  UNIQUE KEY uq_wallet_user_address (user_id, address),\\n  UNIQUE KEY uq_wallet_id_user (id, user_id),\\n',
      '  UNIQUE KEY uq_wallet_address (address),\\n',
      'restore_v3_2_wallet_unique'
    );
    schema = replaceRequired(
      schema,
      '  CONSTRAINT fk_recharge_wallet_owner FOREIGN KEY (wallet_id, user_id) REFERENCES wallets(id, user_id) ON DELETE RESTRICT',
      '  CONSTRAINT fk_recharge_wallet FOREIGN KEY (wallet_id) REFERENCES wallets(id) ON DELETE RESTRICT',
      'restore_v3_2_recharge_fk'
    );
    schema = replaceRequired(schema, v4Enum, legacyEnum, 'restore_pre_v4_energy_enum');
    if (schema.includes(v4Enum)) throw new Error('LEGACY_SCHEMA_ENUM_REPLACEMENT_FAILED');

    await connection.query(schema);
    await connection.query('USE `' + database + '`');
    await connection.execute(
      'INSERT INTO users (telegram_id, referral_code) VALUES (?,?)',
      [990000001, 'upgrade-v4-fixture']
    );
    await connection.execute(
      'INSERT INTO wallets (user_id,address) VALUES (1,?)',
      ['TUpgradeFixtureWalletAddress']
    );
    await connection.execute(
      "INSERT INTO recharge_orders (user_id,wallet_id,amount) VALUES (1,1,'2.500000')"
    );
    await connection.execute(
      "INSERT INTO energy_orders (user_id,receiver_address,energy_amount,quoted_price,status) VALUES (1,?,?,?,'processing')",
      ['TUpgradeFixtureEnergyAddress', 65000, '1.250000']
    );

    const migrationEnv = {
      ...process.env,
      DB_HOST: process.env.INSTALL_TEST_DB_HOST || '127.0.0.1',
      DB_PORT: String(process.env.INSTALL_TEST_DB_PORT || 3306),
      DB_USER: process.env.INSTALL_TEST_DB_USER || 'root',
      DB_PASSWORD: process.env.INSTALL_TEST_DB_PASSWORD || 'root',
      DB_NAME: database
    };

    // Exercise the same ordered legacy migrations used by upgrade-v3.4.sh.
    await runLegacyMigration('scripts/migrate-v3.1.js', migrationEnv);
    await runLegacyMigration('scripts/migrate-v3.1.js', migrationEnv);
    await runLegacyMigration('scripts/migrate-v3.3.js', migrationEnv);
    await runLegacyMigration('scripts/migrate-v3.3.js', migrationEnv);

    const [walletColumns] = await connection.execute(
      'SELECT column_name FROM information_schema.columns WHERE table_schema=? AND table_name=? AND column_name IN (?,?,?)',
      [database, 'wallets', 'scan_from_timestamp', 'trc20_cursor', 'trx_cursor']
    );
    if (walletColumns.length !== 3) throw new Error('V3_1_WALLET_COLUMNS_MISSING');

    const [walletIndexes] = await connection.execute(
      'SELECT index_name FROM information_schema.statistics WHERE table_schema=? AND table_name=? AND non_unique=0',
      [database, 'wallets']
    );
    const indexNames = new Set(walletIndexes.map(row => String(row.INDEX_NAME || row.index_name)));
    if (indexNames.has('uq_wallet_address') || !indexNames.has('uq_wallet_user_address') || !indexNames.has('uq_wallet_id_user')) {
      throw new Error('V3_3_WALLET_UNIQUE_INDEXES_INVALID');
    }

    const [foreignKeys] = await connection.execute(
      'SELECT constraint_name FROM information_schema.referential_constraints WHERE constraint_schema=? AND table_name=?',
      [database, 'recharge_orders']
    );
    const fkNames = new Set(foreignKeys.map(row => String(row.CONSTRAINT_NAME || row.constraint_name)));
    if (fkNames.has('fk_recharge_wallet') || !fkNames.has('fk_recharge_wallet_owner')) {
      throw new Error('V3_3_RECHARGE_WALLET_OWNER_FK_INVALID');
    }

    const migration = fs.readFileSync(migrationPath, 'utf8');
    await connection.query(migration);
    await connection.query(migration);

    const [recharges] = await connection.execute('SELECT id,user_id,wallet_id,amount FROM recharge_orders WHERE id=1');
    if (recharges.length !== 1 || Number(recharges[0].user_id) !== 1 || Number(recharges[0].wallet_id) !== 1) {
      throw new Error('EXISTING_RECHARGE_ORDER_NOT_PRESERVED');
    }
    const [orders] = await connection.execute('SELECT id,status FROM energy_orders WHERE id=1');
    if (orders.length !== 1 || orders[0].status !== 'processing') throw new Error('EXISTING_ENERGY_ORDER_NOT_PRESERVED');

    const [tables] = await connection.execute(
      'SELECT table_name FROM information_schema.tables WHERE table_schema=? AND table_name IN (?,?,?)',
      [database, 'background_jobs', 'event_inbox', 'event_outbox']
    );
    const names = new Set(tables.map(row => String(row.TABLE_NAME || row.table_name)));
    for (const name of ['background_jobs', 'event_inbox', 'event_outbox']) {
      if (!names.has(name)) throw new Error('MISSING_UPGRADE_TABLE:' + name);
    }

    const [columns] = await connection.execute(
      'SELECT column_type FROM information_schema.columns WHERE table_schema=? AND table_name=? AND column_name=?',
      [database, 'energy_orders', 'status']
    );
    const statusType = String(columns[0]?.COLUMN_TYPE || columns[0]?.column_type || '');
    if (!statusType.includes('submission_unknown') || !statusType.includes('cancelled')) {
      throw new Error('UPGRADE_ENUM_STATES_MISSING');
    }

    process.stdout.write('[existing-install-upgrade] V3.1, V3.3, and V4 migrations passed twice; existing wallet, recharge, and energy records preserved\\n');
  } finally {
    await connection.query('DROP DATABASE IF EXISTS `' + database + '`').catch(() => {});
    await connection.end();
  }
}

main().catch(error => {
  process.stderr.write('[existing-install-upgrade] failed: ' + error.message + '\\n');
  process.exitCode = 1;
});
