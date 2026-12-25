import { adminAuth } from '../src/lib/firebase-admin.ts';
import { connectDatabase, createPool, closeDatabase } from '../src/db/index.ts';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';

// Operator-only provisioning. There is deliberately no HTTP endpoint for this.
const prompt = createInterface({ input: stdin, output: stdout });
async function provision() {
  if (!stdin.isTTY || process.env.FIREBASE_AUTH_EMULATOR_HOST)
    throw Error('Use an interactive terminal with live credentials.');
  const email = (await prompt.question('Dedicated Google account email: '))
    .trim()
    .toLowerCase();
  const account = await adminAuth.getUserByEmail(email);
  if (
    account.disabled ||
    !account.emailVerified ||
    account.email?.toLowerCase() !== email ||
    !account.providerData.some(
      (p) => p.providerId === 'google.com' && p.email?.toLowerCase() === email
    )
  )
    throw Error('Sign in with a verified Google account first.');
  await connectDatabase();
  const pool = createPool();
  const { rows } = await pool.query(
    'SELECT u.id,u.role,u.account_status,EXISTS(SELECT 1 FROM vendors WHERE owner_user_id=u.id) AS owns_stall FROM users u WHERE u.uid=$1 AND lower(u.email)=$2',
    [account.uid, email]
  );
  const u = rows[0];
  if (
    !u ||
    u.owns_stall ||
    u.role !== 'customer' ||
    u.account_status !== 'active'
  )
    throw Error(
      'Use a separate, active customer account with no vendor profile. Check whether admin access already exists.'
    );
  const confirmation = await prompt.question(
    'Grant full Snackit administrator access to ' +
      email +
      '? Type GRANT ADMIN: '
  );
  if (confirmation !== 'GRANT ADMIN') return console.log('Cancelled.');
  const result = await pool.query(
    "UPDATE users SET role='admin',onboarding_completed=true WHERE id=$1 AND uid=$2 AND role='customer' AND account_status='active' AND NOT EXISTS(SELECT 1 FROM vendors WHERE owner_user_id=$1)",
    [u.id, account.uid]
  );
  if (result.rowCount !== 1) throw Error('Account changed. No access granted.');
  console.log('Access granted. Sign in again at /admin.');
}
try {
  await provision();
} catch (e) {
  const code = (e as { code?: string }).code;
  console.error(
    code === 'auth/user-not-found'
      ? 'Sign in with Google on Snackit once before provisioning.'
      : code || (e as Error).message
  );
  process.exitCode = 1;
} finally {
  prompt.close();
  await closeDatabase();
}
