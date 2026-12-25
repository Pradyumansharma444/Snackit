import 'dotenv/config';
import { checkAccountStorage, closeDatabase } from '../src/db/index.ts';

const env = process.env;
let ok = true;
function report(pass: boolean, label: string, help: string) {
  if (!pass) ok = false;
  console.log(pass ? 'OK' : 'CHECK', label, pass ? '' : help);
}
async function main() {
  const cloud = Boolean(env.CLOUD_SQL_INSTANCE?.trim());
  const iam = env.CLOUD_SQL_AUTH_TYPE === 'IAM';
  const configured = cloud
    ? !!(
        env.CLOUD_SQL_USER &&
        (iam || env.CLOUD_SQL_PASSWORD) &&
        env.SQL_DB_NAME
      )
    : !!(env.DATABASE_URL || (env.SQL_HOST && env.SQL_DB_NAME && env.SQL_USER));
  console.log(
    'Database mode',
    cloud
      ? iam
        ? 'Cloud SQL connector with IAM'
        : 'Cloud SQL connector'
      : 'Direct PostgreSQL'
  );
  report(
    configured,
    'Database configuration',
    cloud
      ? iam
        ? 'Set CLOUD_SQL_USER and SQL_DB_NAME locally.'
        : 'Set CLOUD_SQL_USER, CLOUD_SQL_PASSWORD and SQL_DB_NAME locally.'
      : 'Set DATABASE_URL or the SQL connection fields.'
  );
  if (cloud && (env.DATABASE_URL || env.SQL_ADMIN_PASSWORD || env.SQL_PASSWORD))
    console.log(
      'NOTICE Old direct database settings are ignored. Retire old credentials and remove unused entries from the runtime environment.'
    );
  if (configured) {
    try {
      await checkAccountStorage();
      report(true, 'Account schema and access', '');
    } catch {
      report(
        false,
        'Account storage',
        'Check runtime role, connection, IAM, schema and sequence grants.'
      );
    } finally {
      await closeDatabase();
    }
  }
  const project = env.VITE_FIREBASE_PROJECT_ID;
  report(
    !!(
      project &&
      project === env.FIREBASE_PROJECT_ID &&
      env.VITE_FIREBASE_API_KEY &&
      env.VITE_FIREBASE_AUTH_DOMAIN &&
      env.VITE_FIREBASE_APP_ID
    ),
    'Firebase web configuration',
    'Configure the web app and matching backend project ID.'
  );
  try {
    const { checkFirebaseCredentials } =
      await import('../src/lib/firebase-admin.ts');
    await checkFirebaseCredentials();
    report(true, 'Firebase Admin credential available', '');
  } catch {
    report(
      false,
      'Firebase Admin credentials',
      'Set up Application Default Credentials or a complete server credential pair.'
    );
  }
  let https = false;
  try {
    https = new URL(env.APP_URL ?? '').protocol === 'https:';
  } catch {}
  if (!https)
    console.log(
      'NOTICE Use an authorized HTTPS staging domain for real phone verification.'
    );
  console.log(
    'Provider settings, SMS delivery and real sign-in still require a staging test.'
  );
  process.exitCode = ok ? 0 : 1;
}
main().catch(() => {
  console.error('Backend check incomplete. See docs/snackit/backend.md.');
  process.exitCode = 1;
});
