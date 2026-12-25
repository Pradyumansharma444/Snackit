import 'dotenv/config';
import {
  AuthTypes,
  Connector,
  IpAddressTypes,
} from '@google-cloud/cloud-sql-connector';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema.ts';
import { connectionOptions } from './connection.ts';

let pool: Pool | undefined;
let connector: Connector | undefined;
let opening: Promise<void> | undefined;
let retryAt = 0;
export let db: NodePgDatabase<typeof schema>;

// Cloud SQL can assign elevated privileges to built-in users. Check effective
// membership once before publishing the pool to request handlers.
export async function checkRuntimeRole(client: Pick<Pool, 'query'>) {
  const result = await client.query(`
    SELECT EXISTS (
      SELECT 1 FROM pg_roles
      WHERE (rolsuper OR rolcreatedb OR rolcreaterole OR rolbypassrls OR rolname = 'cloudsqlsuperuser')
      AND pg_has_role(current_user, oid, 'MEMBER')
    ) AS elevated
  `);
  if (result.rows[0]?.elevated !== false)
    throw new Error('A restricted application role is required.');
}

async function open() {
  const instance = process.env.CLOUD_SQL_INSTANCE?.trim();
  let config: PoolConfig;
  if (instance) {
    // A dedicated runtime identity is separate from old URLs and migration credentials.
    const user = process.env.CLOUD_SQL_USER;
    const password = process.env.CLOUD_SQL_PASSWORD;
    const database = process.env.SQL_DB_NAME;
    const iam = process.env.CLOUD_SQL_AUTH_TYPE === 'IAM';
    if (!user || (!iam && !password) || !database)
      throw new Error('Missing Cloud SQL application configuration.');
    if (
      user.trim().toLowerCase() === 'postgres' ||
      user === process.env.SQL_ADMIN_USER
    )
      throw new Error('Use a dedicated Cloud SQL runtime role.');
    const client = new Connector();
    try {
      const options = await client.getOptions({
        instanceConnectionName: instance,
        authType: iam ? AuthTypes.IAM : AuthTypes.PASSWORD,
        ipType:
          process.env.CLOUD_SQL_IP_TYPE === 'PRIVATE'
            ? IpAddressTypes.PRIVATE
            : IpAddressTypes.PUBLIC,
      });
      config = { ...options, user, database, ...(iam ? {} : { password }) };
      connector = client;
    } catch (error) {
      client.close();
      throw error;
    }
  } else {
    config = connectionOptions(process.env);
    if (!config.database || !config.user)
      throw new Error('PostgreSQL configuration required.');
  }
  const candidate = new Pool({
    ...config,
    max: 10,
    connectionTimeoutMillis: 6500,
    idleTimeoutMillis: 30000,
    statement_timeout: 12000,
    query_timeout: 15000,
  });
  candidate.on('error', () =>
    console.error('PostgreSQL idle connection closed unexpectedly.')
  );
  if (instance) {
    try {
      await checkRuntimeRole(candidate);
    } catch (error) {
      await candidate.end();
      connector?.close();
      connector = undefined;
      throw error;
    }
  }
  pool = candidate;
  db = drizzle(pool, { schema });
}

// Initialize once, including when several first requests arrive together.
export async function connectDatabase() {
  if (pool) return;
  if (Date.now() < retryAt)
    throw new Error('Database temporarily unavailable.');
  opening ??= open().catch((error) => {
    retryAt = Date.now() + 10000;
    opening = undefined;
    throw error;
  });
  await opening;
}
export function createPool() {
  if (!pool) throw new Error('Database not initialized.');
  return pool;
}
export async function closeDatabase() {
  try {
    await pool?.end();
  } finally {
    connector?.close();
    connector = undefined;
    pool = undefined;
    opening = undefined;
    retryAt = 0;
  }
}

export async function checkAccountStorage() {
  await connectDatabase();
  const accountPool = createPool();
  await accountPool.query(
    'SELECT u.uid, u.account_status, u.role, u.onboarding_completed, c.customer_id, v.vendor_id, d.status FROM users u, customer_profiles c, vendors v, vendor_documents d LIMIT 0'
  );
  // Privilege checks do not insert records or advance account sequences.
  const result = await accountPool.query(`
    SELECT bool_and(
      has_table_privilege(tbl, 'SELECT') AND has_table_privilege(tbl, 'INSERT')
      AND has_table_privilege(tbl, 'UPDATE')
      AND COALESCE(has_sequence_privilege(pg_get_serial_sequence(tbl, 'id'), 'USAGE'), false)
    ) AS ready
    FROM unnest(ARRAY['users', 'customer_profiles','vendors','vendor_documents']) AS names(tbl)
  `);
  if (result.rows[0]?.ready !== true)
    throw new Error('Account storage permissions required.');
}
