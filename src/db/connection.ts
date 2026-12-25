import { readFileSync } from 'node:fs';

// Use the same certificate policy in the app, diagnostics and migration CLI.
// Keep credentials out of log messages and let pg receive only one SSL policy.
export function connectionOptions(env: NodeJS.ProcessEnv, migration = false) {
  if (
    migration &&
    env.CLOUD_SQL_INSTANCE?.trim() &&
    !env.MIGRATION_DATABASE_URL?.trim()
  ) {
    throw new Error(
      'Configure MIGRATION_DATABASE_URL separately for schema changes.'
    );
  }
  const raw =
    (migration && env.MIGRATION_DATABASE_URL?.trim()) ||
    env.DATABASE_URL?.trim();
  let url: URL | undefined;
  if (raw) {
    try {
      url = new URL(raw);
      if (!['postgres:', 'postgresql:'].includes(url.protocol))
        throw new Error();
    } catch {
      throw new Error(
        'Invalid PostgreSQL URL. Check the database configuration.'
      );
    }
  }
  const host =
    url?.hostname.replace(/^\[|\]$/g, '') || env.SQL_HOST || 'localhost';
  const local = ['localhost', '127.0.0.1', '::1'].includes(host);
  const port = Number(url ? url.port || 5432 : env.SQL_PORT || 5432);
  const tls =
    !local ||
    env.SQL_SSL === 'true' ||
    Boolean(env.SQL_CA_FILE) ||
    ['require', 'verify-ca', 'verify-full'].includes(
      url?.searchParams.get('sslmode') || ''
    ) ||
    url?.searchParams.get('ssl') === 'true';
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error('Invalid PostgreSQL port.');
  const caFile = env.SQL_CA_FILE || url?.searchParams.get('sslrootcert');
  const ssl = tls
    ? {
        rejectUnauthorized: true,
        ...(caFile ? { ca: readFileSync(caFile, 'utf8') } : {}),
        ...(url?.searchParams.get('sslcert')
          ? { cert: readFileSync(url.searchParams.get('sslcert')!, 'utf8') }
          : {}),
        ...(url?.searchParams.get('sslkey')
          ? { key: readFileSync(url.searchParams.get('sslkey')!, 'utf8') }
          : {}),
      }
    : (false as const);
  try {
    return {
      host,
      port,
      ssl,
      user: url
        ? decodeURIComponent(url.username)
        : (migration && env.SQL_ADMIN_USER) || env.SQL_USER || '',
      password: url
        ? decodeURIComponent(url.password)
        : (migration && env.SQL_ADMIN_PASSWORD) || env.SQL_PASSWORD || '',
      database: url
        ? decodeURIComponent(url.pathname.slice(1))
        : env.SQL_DB_NAME || '',
      ...(url?.searchParams.get('channel_binding') === 'require'
        ? { enableChannelBinding: true }
        : {}),
      ...(url?.searchParams.get('options')
        ? { options: url.searchParams.get('options')! }
        : {}),
    };
  } catch {
    throw new Error('Invalid encoding in the database configuration.');
  }
}
