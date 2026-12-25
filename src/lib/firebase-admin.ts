import {
  initializeApp,
  getApps,
  cert,
  applicationDefault,
} from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import 'dotenv/config';
import firebaseConfig from '../../firebase-applet-config.json';

const projectId =
  process.env.FIREBASE_PROJECT_ID ||
  process.env.VITE_FIREBASE_PROJECT_ID ||
  firebaseConfig.projectId;

const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
if (
  process.env.FIREBASE_AUTH_EMULATOR_HOST &&
  (process.env.NODE_ENV !== 'development' ||
    projectId !== 'demo-snackit' ||
    process.env.FIREBASE_AUTH_EMULATOR_HOST !== '127.0.0.1:9099' ||
    process.env.CLOUD_SQL_INSTANCE ||
    !process.env.DATABASE_URL?.startsWith('postgresql://postgres@127.0.0.1:'))
) {
  throw new Error(
    'Firebase Auth emulator requires the isolated local preview.'
  );
}
const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');

if (Boolean(clientEmail) !== Boolean(privateKey))
  throw new Error(
    'Configure both Firebase Admin credential fields or use Application Default Credentials.'
  );
if (
  process.env.VITE_FIREBASE_PROJECT_ID &&
  projectId !== process.env.VITE_FIREBASE_PROJECT_ID
)
  throw new Error('Firebase project configuration does not match.');
if (!getApps().length) {
  if (projectId && clientEmail && privateKey) {
    initializeApp({
      credential: cert({
        projectId,
        clientEmail,
        privateKey,
      }),
      projectId,
    });
  } else {
    initializeApp({
      credential: applicationDefault(),
      projectId,
    });
  }
}

export const adminAuth = getAuth();

let checkedUntil = 0;
let pending: Promise<void> | undefined;
// Verify credentials before offering SMS. Never return the access token to the client.
export async function checkFirebaseCredentials() {
  if (
    process.env.FIREBASE_AUTH_EMULATOR_HOST === '127.0.0.1:9099' &&
    process.env.NODE_ENV === 'development' &&
    projectId === 'demo-snackit'
  ) {
    const response = await fetch('http://127.0.0.1:9099/', {
      signal: AbortSignal.timeout(2000),
    });
    if (!response.ok) throw new Error('Local Auth emulator unavailable.');
    return;
  }
  if (Date.now() < checkedUntil) return;
  const credential = adminAuth.app.options.credential;
  if (!credential) throw new Error('Missing Firebase credentials.');
  pending ??= credential
    .getAccessToken()
    .then(() => {
      checkedUntil = Date.now() + 60_000;
    })
    .finally(() => {
      pending = undefined;
    });
  return pending;
}
