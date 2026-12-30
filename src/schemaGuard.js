'use strict';

const REQUIRED_TABLES = Object.freeze(['background_jobs', 'event_inbox', 'event_outbox', 'energy_orders']);
const REQUIRED_COLUMNS = Object.freeze({
  event_inbox: [
    'id', 'provider', 'provider_event_id', 'network', 'event_type', 'body_sha256', 'payload_json',
    'signature_valid', 'status', 'attempts', 'available_at', 'lease_token', 'lease_expires_at',
    'received_at', 'processed_at', 'last_error_code'
  ],
  background_jobs: [
    'id', 'job_type', 'payload_json', 'dedupe_key', 'status', 'priority', 'attempts', 'max_attempts',
    'available_at', 'lease_token', 'lease_expires_at', 'last_error_code', 'created_at', 'updated_at', 'completed_at'
  ],
  event_outbox: [
    'id', 'event_key', 'aggregate_type', 'aggregate_id', 'event_type', 'payload_json', 'status',
    'attempts', 'available_at', 'lease_token', 'lease_expires_at', 'last_error_code', 'created_at', 'delivered_at'
  ],
  energy_orders: [
    'id', 'user_id', 'receiver_address', 'energy_amount', 'duration_minutes', 'quoted_price', 'currency',
    'status', 'provider_name', 'provider_order_id', 'tx_hash', 'failure_reason', 'created_at', 'updated_at'
  ]
});
const REQUIRED_INDEXES = Object.freeze([
  ['event_inbox', 'uq_event_inbox_provider_event', 0, ['provider', 'provider_event_id']],
  ['event_inbox', 'idx_event_inbox_status_received', 1, ['status', 'available_at', 'received_at']],
  ['event_inbox', 'idx_event_inbox_lease', 1, ['status', 'lease_expires_at']],
  ['event_inbox', 'idx_event_inbox_network_type', 1, ['network', 'event_type']],
  ['background_jobs', 'uq_background_jobs_dedupe', 0, ['dedupe_key']],
  ['background_jobs', 'idx_background_jobs_claim', 1, ['status', 'available_at', 'priority', 'id']],
  ['background_jobs', 'idx_background_jobs_lease', 1, ['status', 'lease_expires_at']],
  ['background_jobs', 'idx_background_jobs_type_created', 1, ['job_type', 'created_at']],
  ['event_outbox', 'uq_event_outbox_event_key', 0, ['event_key']],
  ['event_outbox', 'idx_event_outbox_dispatch', 1, ['status', 'available_at', 'id']],
  ['event_outbox', 'idx_event_outbox_lease', 1, ['status', 'lease_expires_at']],
  ['event_outbox', 'idx_event_outbox_aggregate', 1, ['aggregate_type', 'aggregate_id']],
  ['energy_orders', 'idx_energy_user_time', 1, ['user_id', 'created_at']],
  ['energy_orders', 'idx_energy_status', 1, ['status', 'created_at']]
]);
const REQUIRED_ENERGY_STATES = Object.freeze([
  'pending_provider', 'submitting', 'submission_unknown', 'processing',
  'completed', 'failed', 'refunded', 'cancelled'
]);

function schemaError(details = {}) {
  const error = new Error('V4_SCHEMA_MIGRATION_REQUIRED');
  error.code = 'V4_SCHEMA_MIGRATION_REQUIRED';
  Object.assign(error, details);
  return error;
}

async function assertV4Schema(pool) {
  const [tableRows] = await pool.execute(
    'SELECT table_name FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN (?,?,?,?)',
    REQUIRED_TABLES
  );
  const present = new Set(tableRows.map(row => String(row.table_name || row.TABLE_NAME)));
  const missingTables = REQUIRED_TABLES.filter(name => !present.has(name));
  if (missingTables.length) throw schemaError({ missingTables });

  const [columnRows] = await pool.execute(
    'SELECT table_name,column_name,column_type,is_nullable FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name IN (?,?,?,?)',
    REQUIRED_TABLES
  );
  const columns = new Map();
  for (const row of columnRows) {
    const table = String(row.table_name || row.TABLE_NAME);
    const name = String(row.column_name || row.COLUMN_NAME);
    if (!columns.has(table)) columns.set(table, new Map());
    columns.get(table).set(name, row);
  }
  const missingColumns = [];
  for (const [table, required] of Object.entries(REQUIRED_COLUMNS)) {
    const found = columns.get(table) || new Map();
    for (const name of required) if (!found.has(name)) missingColumns.push(table + '.' + name);
  }
  const statusType = String(columns.get('energy_orders')?.get('status')?.column_type ||
    columns.get('energy_orders')?.get('status')?.COLUMN_TYPE || '').toLowerCase();
  const missingStates = REQUIRED_ENERGY_STATES.filter(state => !statusType.includes(state));
  if (missingColumns.length || missingStates.length) {
    throw schemaError({ missingColumns, missingEnergyOrderStates: missingStates });
  }

  const [indexRows] = await pool.execute(
    'SELECT table_name,index_name,non_unique,column_name,seq_in_index FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name IN (?,?,?,?)',
    REQUIRED_TABLES
  );
  const actual = new Map();
  for (const row of indexRows) {
    const table = String(row.table_name || row.TABLE_NAME);
    const name = String(row.index_name || row.INDEX_NAME);
    const key = table + '.' + name;
    if (!actual.has(key)) actual.set(key, { unique: Number(row.non_unique ?? row.NON_UNIQUE), columns: [] });
    actual.get(key).columns.push({
      sequence: Number(row.seq_in_index ?? row.SEQ_IN_INDEX),
      name: String(row.column_name || row.COLUMN_NAME)
    });
  }

  const missingIndexes = [];
  const invalidIndexes = [];
  for (const [table, name, unique, expectedColumns] of REQUIRED_INDEXES) {
    const key = table + '.' + name;
    const index = actual.get(key);
    if (!index) { missingIndexes.push(key); continue; }
    const actualColumns = index.columns.sort((a, b) => a.sequence - b.sequence).map(item => item.name);
    if (index.unique !== unique || actualColumns.length !== expectedColumns.length ||
        actualColumns.some((column, i) => column !== expectedColumns[i])) {
      invalidIndexes.push(key);
    }
  }
  if (missingIndexes.length || invalidIndexes.length) {
    throw schemaError({ missingIndexes, invalidIndexes });
  }
  return true;
}

module.exports = { REQUIRED_TABLES, REQUIRED_COLUMNS, REQUIRED_INDEXES, REQUIRED_ENERGY_STATES, assertV4Schema };
