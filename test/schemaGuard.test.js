'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { assertV4Schema, REQUIRED_TABLES, REQUIRED_COLUMNS, REQUIRED_INDEXES, REQUIRED_ENERGY_STATES } = require('../src/schemaGuard');

function schemaRows({ omitColumn = null, omitIndex = null, badIndex = null, statusType = null } = {}) {
  const tables = REQUIRED_TABLES.map(table_name => ({ table_name }));
  const columns = [];
  for (const [table_name, names] of Object.entries(REQUIRED_COLUMNS)) {
    for (const column_name of names) {
      if (omitColumn === table_name + '.' + column_name) continue;
      columns.push({
        table_name, column_name,
        column_type: table_name === 'energy_orders' && column_name === 'status'
          ? (statusType || "enum('" + REQUIRED_ENERGY_STATES.join("','") + "')")
          : 'varchar(190)',
        is_nullable: 'YES'
      });
    }
  }
  const indexes = [];
  for (const [table_name, index_name, unique, names] of REQUIRED_INDEXES) {
    if (omitIndex === table_name + '.' + index_name) continue;
    const selected = badIndex === table_name + '.' + index_name ? [...names].reverse() : names;
    selected.forEach((column_name, i) => indexes.push({
      table_name, index_name, non_unique: unique, column_name, seq_in_index: i + 1
    }));
  }
  return { tables, columns, indexes };
}

function fakePool(options = {}) {
  const rows = schemaRows(options);
  return {
    execute: async sql => {
      if (sql.includes('information_schema.tables')) return [rows.tables, []];
      if (sql.includes('information_schema.columns')) return [rows.columns, []];
      if (sql.includes('information_schema.statistics')) return [rows.indexes, []];
      throw new Error('Unexpected SQL: ' + sql);
    }
  };
}

test('schema guard requires all durable event tables', async () => {
  const pool = { execute: async () => [[{ table_name: 'event_inbox' }], []] };
  await assert.rejects(() => assertV4Schema(pool), error =>
    error.code === 'V4_SCHEMA_MIGRATION_REQUIRED' &&
    error.missingTables.includes('background_jobs') &&
    error.missingTables.includes('event_outbox')
  );
});

test('schema guard rejects missing required V4 columns', async () => {
  await assert.rejects(() => assertV4Schema(fakePool({ omitColumn: 'background_jobs.lease_token' })), error =>
    error.code === 'V4_SCHEMA_MIGRATION_REQUIRED' &&
    error.missingColumns.includes('background_jobs.lease_token')
  );
});

test('schema guard rejects missing or malformed durable queue indexes', async () => {
  await assert.rejects(() => assertV4Schema(fakePool({ omitIndex: 'event_outbox.uq_event_outbox_event_key' })), error =>
    error.code === 'V4_SCHEMA_MIGRATION_REQUIRED' &&
    error.missingIndexes.includes('event_outbox.uq_event_outbox_event_key')
  );
  await assert.rejects(() => assertV4Schema(fakePool({ badIndex: 'background_jobs.idx_background_jobs_claim' })), error =>
    error.code === 'V4_SCHEMA_MIGRATION_REQUIRED' &&
    error.invalidIndexes.includes('background_jobs.idx_background_jobs_claim')
  );
});

test('schema guard requires all V4 energy order states', async () => {
  await assert.rejects(() => assertV4Schema(fakePool({
    statusType: "enum('pending_provider','processing','completed','failed','refunded')"
  })), error =>
    error.code === 'V4_SCHEMA_MIGRATION_REQUIRED' &&
    error.missingEnergyOrderStates.includes('submission_unknown') &&
    error.missingEnergyOrderStates.includes('cancelled')
  );
});

test('schema guard accepts a complete V4 schema manifest', async () => {
  assert.equal(await assertV4Schema(fakePool()), true);
});
