import { test } from 'node:test';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';
import { readStallQr } from '../src/utils/checkin.ts';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { generateDrizzleJson, generateMigration } from 'drizzle-kit/api';
import * as schema from '../src/db/schema.ts';
import { connectionOptions } from '../src/db/connection.ts';

test('database connection settings isolate migrations and require validated TLS off loopback', () => {
  assert.equal(connectionOptions({ SQL_HOST: '127.0.0.1' }).ssl, false);
  const remote = connectionOptions({
    DATABASE_URL: 'postgresql://app@db.example.test/app?sslmode=disable',
    SQL_SSL: 'false',
  });
  assert.deepEqual(remote.ssl, { rejectUnauthorized: true });
  assert.throws(
    () =>
      connectionOptions(
        {
          CLOUD_SQL_INSTANCE: 'test:region:db',
          DATABASE_URL: 'postgresql://app@localhost/app',
        },
        true
      ),
    /MIGRATION_DATABASE_URL/
  );
});

test('Snackit API with disposable PostgreSQL and isolated Firebase fixtures', async (t) => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const mediaDir = mkdtempSync(join(tmpdir(), 'snackit-media-'));
  process.env.SNACKIT_MEDIA_DIR = mediaDir;
  t.after(() => rmSync(mediaDir, { recursive: true, force: true }));
  const local = new PGlite();
  const socket = new PGLiteSocketServer({
    db: local,
    host: '127.0.0.1',
    port: 0,
    maxConnections: 12,
  });
  t.after(async () => {
    await socket.stop();
    await local.close();
  });
  const ddl = await generateMigration(
    generateDrizzleJson({}),
    generateDrizzleJson(schema)
  );
  await local.exec(ddl.join(';\n'));
  await socket.start();
  const address = socket.getServerConn();
  assert.match(address, /^127\.0\.0\.1:\d+$/);
  // This file runs in a dedicated Node test process. Set all connection overrides
  // before importing any app code, so no tests can contact configured services.
  Object.assign(process.env, {
    NODE_ENV: 'test',
    DOTENV_CONFIG_PATH: 'tests/.no-dotenv',
    CLOUD_SQL_INSTANCE: '',
    DATABASE_URL: 'postgresql://postgres@' + address + '/postgres',
    SQL_SSL: 'false',
    SQL_CA_FILE: '',
    FIREBASE_PROJECT_ID: 'demo-snackit',
    VITE_FIREBASE_PROJECT_ID: 'demo-snackit',
    FIREBASE_CLIENT_EMAIL: '',
    FIREBASE_PRIVATE_KEY: '',
    GEMINI_API_KEY: '',
    GOOGLE_APPLICATION_CREDENTIALS: '',
    FIREBASE_CONFIG: '{}',
    VITE_GOOGLE_MAPS_API_KEY: '',
    GOOGLE_MAPS_API_KEY: '',
  });
  const { adminAuth } = await import('../src/lib/firebase-admin.ts');
  const { closeDatabase, checkRuntimeRole, createPool } = await import(
    '../src/db/index.ts'
  );
  const { createApi } = await import('../server.ts');
  let scanned = '';
  const phone = '+919000000001';
  let credentialReady = false;
  t.mock.method(
    adminAuth.app.options.credential!,
    'getAccessToken',
    async () => {
      if (!credentialReady) throw new Error('fixture offline');
      return { access_token: 'fixture', expires_in: 3600 };
    }
  );
  const checkFlags: boolean[] = [];
  t.mock.method(
    adminAuth,
    'verifyIdToken',
    async (uid: string, check: boolean) => {
      checkFlags.push(check);
      if (uid === 'expired')
        throw Object.assign(new Error('fixture expired'), {
          code: 'auth/id-token-revoked',
        });
      if (uid === 'shop')
        return {
          uid,
          phone_number: phone,
          firebase: { sign_in_provider: 'phone' },
        };
      return {
        uid,
        email: uid + '@example.test',
        email_verified: true,
        name: 'Test User',
        firebase: { sign_in_provider: 'google.com' },
      };
    }
  );
  const server = createApi().listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    server.close();
    await closeDatabase();
  });
  const base =
    'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/api/';
  async function request(
    path: string,
    uid = '',
    body?: unknown,
    status = 200,
    method = body ? 'POST' : 'GET'
  ) {
    const headers = new Headers();
    if (uid) headers.set('Authorization', 'Bearer ' + uid);
    if (body) headers.set('Content-Type', 'application/json');
    const r = await fetch(base + path, {
      method,
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    const result = await r.json();
    assert.equal(
      r.status,
      status,
      method +
        ' ' +
        path +
        ' expected ' +
        status +
        ' got ' +
        r.status +
        ' ' +
        (result.error ?? '')
    );
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.equal(r.headers.get('x-powered-by'), null);
    return result;
  }
  await t.test(
    'preflight reflects service recovery and browsing creates no data',
    async () => {
      await request('auth/ready', '', undefined, 503);
      credentialReady = true;
      assert.equal((await request('auth/ready')).ready, true);
      assert.deepEqual((await request('vendors')).vendors, []);
      assert.deepEqual((await request('website-reviews')).reviews, []);
      assert.equal((await local.query('select uid from users')).rows.length, 0);
    }
  );
  await t.test(
    'Cloud SQL guard distinguishes an admin from a restricted runtime role',
    async () => {
      const client = await createPool().connect();
      try {
        await assert.rejects(
          checkRuntimeRole(client),
          /restricted application role/
        );
        await client.query(
          'CREATE ROLE snackit_fixture NOLOGIN NOCREATEDB NOCREATEROLE'
        );
        await client.query('SET ROLE snackit_fixture');
        await checkRuntimeRole(client);
      } finally {
        await client.query('RESET ROLE');
        client.release();
      }
    }
  );
  await t.test(
    'sign-in, onboarding, session recovery and repeat login preserve the customer identity',
    async () => {
      await request('auth/session', '', undefined, 401);
      assert.equal(
        (await request('auth/session', 'expired', undefined, 401)).code,
        'SESSION_EXPIRED'
      );
      const first = await request('auth/register', 'customer', {
        role: 'customer',
      });
      assert.ok(first.customerId);
      assert.equal(first.user.onboardingCompleted, false);
      assert.equal(
        (await request('customer/activity', 'customer', undefined, 403)).code,
        'ONBOARDING_REQUIRED'
      );
      await request('auth/customer-onboarding', 'customer', {
        name: 'Test Shopper',
        age: '24',
        preferredBudgetMax: '220',
        dietaryPreference: 'all',
      });
      const again = await request('auth/register', 'customer', {
        role: 'customer',
      });
      assert.equal(again.customerId, first.customerId);
      assert.equal(again.user.name, 'Test Shopper');
      assert.equal(again.customerProfile.preferredBudgetMax, 220);
      assert.deepEqual(await request('auth/session', 'customer'), again);
      await request('customer/diet', 'customer', {
        dietaryPreference: 'non_veg',
      });
      assert.equal(
        (await request('auth/session', 'customer')).customerProfile
          .dietaryPreference,
        'non_veg'
      );
      await request(
        'customer/diet',
        'customer',
        { dietaryPreference: 'bad' },
        400
      );
      await request('customer/diet', 'customer', { dietaryPreference: 'all' });
      await request('website-reviews', 'customer', {
        rating: '4',
        reviewText: 'Very easy to browse',
      });
      const published = (await request('website-reviews')).reviews[0];
      assert.equal(published.rating, 4);
      assert.equal(published.customerId, undefined);
      await request('admin/overview', 'customer', undefined, 403);
      await request('vendor/dashboard', 'customer', undefined, 403);
    }
  );
  await t.test(
    'phone partner signup stays private until reviewed by an admin',
    async (t) => {
      assert.equal(
        (await request('auth/session', 'shop', undefined, 401)).code,
        'REGISTRATION_REQUIRED'
      );
      const signup = {
        role: 'vendor',
        name: 'Test Partner',
        age: '28',
        phone,
        businessDetails: {
          businessName: 'Test Kitchen',
          stallType: 'Food stall',
          category: 'Snacks',
          cuisine: 'South Indian',
          description: 'Fresh snacks',
          address: 'Example Street',
          locality: 'Example Town',
          latitude: 19,
          longitude: 72,
          openingTime: '08:30',
          closingTime: '21:00',
          isPureVeg: true,
          legalTermsAccepted: true,
          fssaiNumber: '00000000000000',
          kycVerificationMethod: 'manual',
        },
      };
      const shop = await request('auth/register', 'shop', signup);
      assert.ok(shop.vendorId);
      assert.equal(shop.user.phone, phone);
      assert.equal(shop.customerId, null);
      assert.equal(
        (await request('auth/register', 'shop', signup)).vendorId,
        shop.vendorId
      );
      await request('customer/activity', 'shop', undefined, 403);
      const dash = await request('vendor/dashboard', 'shop');
      assert.equal(dash.vendor.qrTokenSecret, undefined);
      assert.match(dash.qrDataUrl, /^data:image\/png/);
      const upload = (uid: string, bytes: Buffer) =>
        fetch(base + 'vendor/media', {
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + uid,
            'Content-Type': 'application/octet-stream',
          },
          body: new Uint8Array(bytes),
        });
      assert.equal((await upload('customer', Buffer.from('test'))).status, 403);
      assert.equal(
        (await upload('shop', Buffer.from('invalid content'))).status,
        415
      );
      const up = await upload(
        'shop',
        Buffer.from(dash.qrDataUrl.split(',')[1], 'base64')
      );
      assert.equal(up.status, 200);
      const { item } = await up.json();
      const assetUrl = base + 'stall-media/' + shop.vendorId + '/' + item.id;
      assert.equal((await fetch(assetUrl)).status, 404);
      assert.equal(
        (await fetch(assetUrl, { headers: { Authorization: 'Bearer shop' } }))
          .status,
        200
      );
      const { id: assetId, type: assetType, ...settings } = item;
      await request(
        'vendor/media/' + assetId,
        'shop',
        { ...settings, visible: true },
        200,
        'PUT'
      );
      assert.equal((await fetch(assetUrl)).status, 404);
      const image = PNG.sync.read(
        Buffer.from(dash.qrDataUrl.split(',')[1], 'base64')
      );
      const decoded = jsQR(
        new Uint8ClampedArray(image.data),
        image.width,
        image.height
      );
      assert.ok(decoded);
      scanned = readStallQr(decoded.data, shop.vendorId) || '';
      assert.ok(scanned);
      const scan = {
        vendorId: shop.vendorId,
        qrToken: scanned,
        customerLat: 19,
        customerLng: 72,
      };
      assert.equal(
        (await request('visits/verify-qr', 'customer', scan, 400)).errorCode,
        'STALL_UNPUBLISHED'
      );
      await t.test(
        'vendor can edit prices, change stock and remove only owned dishes',
        async () => {
          const { menuItem } = await request('vendor/menu', 'shop', {
            name: 'Masala dosa',
            price: 60,
          });
          const path = 'vendor/menu/' + menuItem.id;
          const changed = await request(
            path,
            'shop',
            { price: 65, isAvailable: false },
            200,
            'PUT'
          );
          assert.equal(changed.menuItem.name, 'Masala dosa');
          assert.equal(changed.menuItem.price, 65);
          assert.equal(changed.menuItem.isAvailable, false);
          await request(path, 'customer', undefined, 403, 'DELETE');
          await request(path, 'shop', undefined, 200, 'DELETE');
          await request(path, 'shop', undefined, 404, 'DELETE');
        }
      );
      await request('vendor/menu', 'shop', { name: 'Fresh idli', price: 35 });
      assert.deepEqual((await request('vendors')).vendors, []);
      await local.query(
        "INSERT INTO users(uid,email,name,role,onboarding_completed) VALUES ('staff','staff@example.test','Test moderator','admin',true)"
      );
      const admin = await request('admin/overview', 'staff');
      assert.equal(admin.users, undefined);
      assert.equal(admin.vendors[0].qrTokenSecret, undefined);
      assert.equal(admin.documents[0].status, 'pending');
      await request(
        'admin/documents/' + admin.documents[0].id + '/review',
        'shop',
        { status: 'verified' },
        403
      );
      await request(
        'admin/documents/' + admin.documents[0].id + '/review',
        'staff',
        { status: 'rejected', adminRemarks: 'Correct the number' }
      );
      const rejected = await request('vendor/dashboard', 'shop');
      assert.equal(rejected.vendor.documentVerificationStatus, 'rejected');
      assert.equal(rejected.documents[0].adminRemarks, 'Correct the number');
      const proof = await request('vendor/documents', 'shop', {
        documentType: 'identity_proof',
        documentNumber: 'test-id',
      });
      await request(
        'admin/documents/' + proof.document.id + '/review',
        'staff',
        { status: 'verified' }
      );
      assert.equal(
        (await request('vendor/dashboard', 'shop')).vendor
          .documentVerificationStatus,
        'rejected'
      );
      const correction = await request('vendor/documents', 'shop', {
        documentType: 'fssai_registration',
        documentNumber: '11111111111111',
      });
      assert.equal(
        (await request('vendor/dashboard', 'shop')).vendor
          .documentVerificationStatus,
        'pending'
      );
      await request(
        'admin/documents/' + correction.document.id + '/review',
        'staff',
        { status: 'verified' }
      );
      assert.deepEqual((await request('vendors')).vendors, []);
      await request('admin/vendors/' + shop.vendorId + '/verify', 'staff', {
        identityVerificationStatus: 'verified',
      });
      const approved = await request('vendor/dashboard', 'shop');
      assert.equal(approved.vendor.fssaiNumber, '11111111111111');
      assert.equal(approved.vendor.documentVerificationStatus, 'verified');
      const published = (await request('vendors')).vendors[0];
      assert.equal(published.vendorId, shop.vendorId);
      assert.equal(published.media[0].id, assetId);
      assert.equal((await fetch(assetUrl)).status, 200);
      assert.equal(
        (await fetch(assetUrl, { headers: { Range: 'bytes=0-9' } })).status,
        206
      );
      await request(
        'vendor/media/' + assetId,
        'shop',
        undefined,
        200,
        'DELETE'
      );
      assert.equal((await fetch(assetUrl)).status, 404);
      assert.equal(published.qrTokenSecret, undefined);
      assert.equal(published.manualCode, undefined);
      assert.equal(published.menuItems[0].price, 35);
      await t.test('Dish gallery order, private removal and upload validation',async()=>{
      const photo=async()=>{
        const r=await upload('shop',Buffer.from(dash.qrDataUrl.split(',')[1],'base64'));
        const {item}=await r.json();
        return {id:item.id,caption:'A fresh dish',shape:'circle',theme:'mint',motion:'float',zoom:1.1,focus:40}
      };
      const a=await photo(),b=await photo();
      const dish={name:'Menu photo test',price:45};
      await request('vendor/media/'+a.id,'shop',{...settings,placement:'reel',visible:true},400,'PUT');
      await request('vendor/menu','shop',{...dish,gallery:[a,a]},400);
      await request('vendor/menu','shop',{...dish,gallery:[{...a,id:assetId}]},400);
      const {menuItem}=await request('vendor/menu','shop',{...dish,gallery:[b,a]});
      const page=async()=>(await request('vendors')).vendors[0];
      const stall=await page();
      assert.equal(stall.media[0].theme,'mint');
      assert.equal(stall.media[0].dishId,menuItem.id);
      assert.equal(stall.menuItems.find((i:{id:number})=>i.id===menuItem.id).imageUrl,base.slice(base.indexOf('/api'))+'stall-media/'+shop.vendorId+'/'+b.id);
      const path='vendor/menu/'+menuItem.id;
      await request(path,'shop',{gallery:[a]},200,'PUT');
      assert.equal((await page()).media[0].id,a.id);
      assert.equal((await fetch(base+'stall-media/'+shop.vendorId+'/'+b.id)).status,404);
      await request(path,'shop',undefined,200,'DELETE');
      assert.equal((await page()).media.length,0);
      });

      const saved = await request(
        'vendors/' + shop.vendorId + '/favourite',
        'customer',
        {}
      );
      assert.equal(saved.isFavourite, true);
      assert.equal(
        (await request('customer/activity', 'customer')).favourites.length,
        1
      );
    }
  );
  await t.test(
    'customer visit and review references stay separate from vendor and account identifiers',
    async () => {
      const {
        rows: [stall],
      } = await local.query<{ vendor_id: string }>(
        'SELECT vendor_id FROM vendors'
      );
      const vendorId = stall.vendor_id;
      const visit = await request('visits/verify-qr', 'customer', {
        vendorId,
        qrToken: scanned,
        customerLat: 19,
        customerLng: 72,
      });
      assert.ok(visit.visit.visitCode);
      await request(
        'visits/verify-qr',
        'customer',
        { vendorId, qrToken: scanned, customerLat: 19, customerLng: 72 },
        400
      );
      const review = await request('reviews', 'customer', {
        vendorId,
        tasteRating: '5',
        cleanlinessRating: '5',
        serviceRating: '4',
        valueRating: '5',
        reviewText: 'The dosas were crisp and the food was served hot.',
        photoUrl: '',
      });
      assert.ok(review.success);
      const report = await request('complaints', 'customer', {
        vendorId,
        category: 'pricing',
        title: 'Menu prices',
        description: 'The listed menu prices need an update.',
        evidencePhotoUrl: '',
      });
      assert.ok(report.complaint.complaintCode);
      const dash = await request('vendor/dashboard', 'shop');
      assert.equal(dash.footfallMetrics.recentVisits[0].customerId, undefined);
      assert.equal(dash.footfallMetrics.recentVisits[0].qrTokenUsed, undefined);
      assert.equal(dash.complaints[0].customerId, undefined);
      assert.equal(dash.reviews[0].customerId, undefined);
      assert.ok(dash.reviews[0].reviewCode);
      await request('vendor/reviews/' + dash.reviews[0].id + '/reply', 'shop', {
        replyText: 'Glad you enjoyed the food!',
      });
      await request(
        'vendor/complaints/' + dash.complaints[0].id + '/respond',
        'shop',
        { responseText: 'We updated the prices today.' }
      );
      const history = await request('customer/activity', 'customer');
      assert.equal(history.visits[0].qrTokenUsed, undefined);
      assert.equal(
        history.complaints[0].vendorResponse,
        'We updated the prices today.'
      );
      assert.equal(
        history.reviews[0].vendorReply,
        'Glad you enjoyed the food!'
      );
      assert.equal(history.reviews[0].aiModerationNote, undefined);
    }
  );
  await t.test(
    'four-digit check-in shares QR cooldown and GPS, and limits failed attempts',
    async () => {
      const { manualCode, vendor } = await request('vendor/dashboard', 'shop');
      assert.match(manualCode, /^[0-9]{4}$/);
      const body = {
        vendorId: vendor.vendorId,
        manualCode,
        customerLat: 19,
        customerLng: 72,
      };
      const verify = (data: unknown, status = 400) =>
        request('visits/verify-qr', 'customer', data, status);
      await verify({ ...body, manualCode: '123' });
      await verify({ ...body, manualCode: '00000' });
      await verify({ ...body, manualCode: 1234 });
      await verify({ ...body, qrToken: scanned });
      await verify(body);
      await local.query(
        "UPDATE verified_visits SET visited_at=now()-interval '1 day'"
      );
      await verify({ ...body, customerLat: 20 });
      const wrong = {
        ...body,
        manualCode: manualCode === '0123' ? '0000' : '0123',
      };
      await verify(wrong);
      assert.ok((await verify(body, 200)).success);
      await verify(body);
      await verify(wrong);
      await verify(wrong, 429);
      const { rows } = await local.query<{ verification_method: string }>(
        'SELECT verification_method FROM verified_visits'
      );
      assert.equal(rows.length, 2);
      assert.ok(rows.some((r) => r.verification_method === 'code_plus_gps'));
    }
  );
  await t.test(
    'suspended accounts lose access and suspended stalls leave discovery',
    async () => {
      await local.query(
        "UPDATE users SET account_status='suspended' WHERE uid='shop'"
      );
      assert.deepEqual((await request('vendors')).vendors, []);
      await local.query(
        "UPDATE users SET account_status='suspended' WHERE uid='customer'"
      );
      assert.equal(
        (await request('auth/session', 'customer', undefined, 403)).code,
        'ACCOUNT_DISABLED'
      );
      assert.ok(checkFlags.length > 0 && checkFlags.every(Boolean));
    }
  );
});
