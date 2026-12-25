import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { generateDrizzleJson, generateMigration } from 'drizzle-kit/api';
import * as schema from '../src/db/schema.ts';

// Dedicated loopback process. Never load .env or use the configured cloud DB.
if (process.env.FIREBASE_AUTH_EMULATOR_HOST !== '127.0.0.1:9099')
  throw new Error('Start the preview with npm run preview:login.');
const local = new PGlite();
const ddl = await generateMigration(
  generateDrizzleJson({}),
  generateDrizzleJson(schema)
);
await local.exec(ddl.join(';\n'));
const socket = new PGLiteSocketServer({
  db: local,
  host: '127.0.0.1',
  port: 0,
  maxConnections: 12,
});
await socket.start();
const address = socket.getServerConn();
if (!/^127\.0\.0\.1:\d+$/.test(address))
  throw new Error('Local database required.');
Object.assign(process.env, {
  NODE_ENV: 'development',
  DOTENV_CONFIG_PATH: 'firebase.preview.json',
  CLOUD_SQL_INSTANCE: '',
  SQL_SSL: 'false',
  SQL_CA_FILE: '',
  DATABASE_URL: 'postgresql://postgres@' + address + '/postgres',
  FIREBASE_CONFIG: '{}',
  FIREBASE_PROJECT_ID: 'demo-snackit',
  FIREBASE_CLIENT_EMAIL: '',
  FIREBASE_PRIVATE_KEY: '',
  VITE_FIREBASE_PROJECT_ID: 'demo-snackit',
  VITE_FIREBASE_API_KEY: 'demo-key',
  VITE_FIREBASE_APP_ID: '1:123:web:demo',
  VITE_FIREBASE_AUTH_DOMAIN: 'demo-snackit.firebaseapp.com',
  VITE_FIREBASE_STORAGE_BUCKET: 'demo-snackit.appspot.com',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '123',
  GEMINI_API_KEY: '',
  VITE_GOOGLE_MAPS_API_KEY: '',
});
const { createApi } = await import('../server.ts');
const { createServer } = await import('vite');
const app = createApi();
const vite = await createServer({
  envDir: false,
  server: { middlewareMode: true, hmr: false },
});
app.use(vite.middlewares);
app.listen(3100, '127.0.0.1', () => {
  console.log(
    'Test accounts only. Data resets on exit. http://127.0.0.1:3100/profile'
  );
});
