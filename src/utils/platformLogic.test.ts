import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateHaversineDistanceKm,
  calculateDistanceMeters,
  formatPermanentIdentityId,
  validateQrCheckInEligibility,
  calculateTransparentVendorReputation,
  filterVendorsForDiscovery,
  normalizeMarqueeOffset,
  resolveMarqueeDirectionFromDelta,
  parseAppRoute,
  findProductWithVendor,
} from './platformLogic';

test('Permanent ID generator produces deterministic unique format', () => {
  const custId = formatPermanentIdentityId('CUST', '88419a2b-1111-2222-3333');
  const vendId = formatPermanentIdentityId('VEND', '40127c9e-aaaa-bbbb-cccc');
  assert.equal(custId, 'CUST-8841-9A2B');
  assert.equal(vendId, 'VEND-4012-7C9E');
});

test('Infinite marquee offset wraps seamlessly in both left and right scroll directions', () => {
  const setWidth = 1200;
  // Moving left past -1200 wraps back near 0
  assert.equal(normalizeMarqueeOffset(-1250, setWidth), -50);
  // Moving right past 0 wraps to negative side of the cloned set so there is no gap
  assert.equal(normalizeMarqueeOffset(100, setWidth), -1100);
  //Swipe left switches direction to -1; swipe right switches direction to +1
  assert.equal(resolveMarqueeDirectionFromDelta(-32, 1), -1);
  assert.equal(resolveMarqueeDirectionFromDelta(45, -1), 1);
  assert.equal(resolveMarqueeDirectionFromDelta(2, -1), -1);
});

test('Customer food discovery filters Vada Pav within ₹20 budget and 1 KM distance', () => {
  const userLat = 19.2063;
  const userLng = 72.8746;

  const vendors = [
    {
      vendorId: 'VEND-4012-7C9E',
      businessName: 'Shree Siddhivinayak Vada Pav Stall',
      category: 'Street Food Stall',
      cuisine: 'Maharashtrian Street Food',
      isOpenNow: true,
      isPureVeg: true,
      latitude: 19.2085, // ~0.31 km away
      longitude: 72.8765,
      reputationScore: 4.8,
      menuItems: [
        {
          id: 1,
          vendorId: 'VEND-4012-7C9E',
          name: 'Classic Masala Vada Pav',
          category: 'Vada Pav & Snacks',
          description:
            'Fresh hot potato vada with dry garlic chutney in soft ladi pav',
          price: 18,
          isVeg: true,
          isAvailable: true,
          imageUrl: '/assets/vadapav.svg',
          updatedAt: new Date().toISOString(),
        },
        {
          id: 2,
          vendorId: 'VEND-4012-7C9E',
          name: 'Cheese Burst Vada Pav',
          category: 'Vada Pav & Snacks',
          description: 'Loaded with Amul cheese',
          price: 45,
          isVeg: true,
          isAvailable: true,
          imageUrl: '/assets/vadapav.svg',
          updatedAt: new Date().toISOString(),
        },
      ],
    },
  ];

  const matched = filterVendorsForDiscovery(vendors, {
    userLat,
    userLng,
    searchQuery: 'Vada Pav',
    maxBudget: 20,
    maxDistanceKm: 1,
  });

  assert.equal(matched.length, 1);
  assert.equal(matched[0].matchingMenuItems.length, 1);
  assert.equal(matched[0].matchingMenuItems[0].name, 'Classic Masala Vada Pav');
  assert.equal(matched[0].matchingMenuItems[0].price, 18);
  assert.ok(matched[0].distanceKm <= 1.0);
});

test('QR check-in validation enforces geofence proximity and duplicate scan cooldown', () => {
  const vendorLat = 19.2085;
  const vendorLng = 72.8765;
  const now = 1700000000000;

  // 1. Valid scan inside geofence (20m away)
  const validScan = validateQrCheckInEligibility({
    customerId: 'CUST-8841-9A2B',
    vendorId: 'VEND-4012-7C9E',
    scannedToken: 'SP-QR-VEND-4012-7C9E-SECRET',
    expectedQrToken: 'SP-QR-VEND-4012-7C9E-SECRET',
    customerLat: 19.2086,
    customerLng: 72.8765,
    vendorLat,
    vendorLng,
    geofenceRadiusMeters: 150,
    cooldownMinutes: 120,
    lastVisitTimestampMs: null,
    nowMs: now,
  });
  assert.equal(validScan.valid, true);
  assert.equal(validScan.isWithinGeofence, true);

  // 2. Duplicate scan 10 minutes later is blocked by cooldown
  const duplicateScan = validateQrCheckInEligibility({
    customerId: 'CUST-8841-9A2B',
    vendorId: 'VEND-4012-7C9E',
    scannedToken: 'SP-QR-VEND-4012-7C9E-SECRET',
    expectedQrToken: 'SP-QR-VEND-4012-7C9E-SECRET',
    customerLat: 19.2086,
    customerLng: 72.8765,
    vendorLat,
    vendorLng,
    geofenceRadiusMeters: 150,
    cooldownMinutes: 120,
    lastVisitTimestampMs: now - 10 * 60 * 1000,
    nowMs: now,
  });
  assert.equal(duplicateScan.valid, false);
  assert.equal(duplicateScan.errorCode, 'COOLDOWN_ACTIVE');

  // 3. Scan from 2.5km away is blocked by geofence
  const farScan = validateQrCheckInEligibility({
    customerId: 'CUST-8841-9A2B',
    vendorId: 'VEND-4012-7C9E',
    scannedToken: 'SP-QR-VEND-4012-7C9E-SECRET',
    expectedQrToken: 'SP-QR-VEND-4012-7C9E-SECRET',
    customerLat: 19.23,
    customerLng: 72.8765,
    vendorLat,
    vendorLng,
    geofenceRadiusMeters: 150,
    cooldownMinutes: 120,
    lastVisitTimestampMs: null,
    nowMs: now,
  });
  assert.equal(farScan.valid, false);
  assert.equal(farScan.errorCode, 'OUTSIDE_GEOFENCE');
});

test('Transparent reputation engine does not penalize vendor for single unverified complaint', () => {
  const rep = calculateTransparentVendorReputation({
    reviews: [
      {
        tasteRating: 5,
        cleanlinessRating: 4,
        serviceRating: 5,
        valueRating: 5,
        overallRating: 4.75,
        moderationStatus: 'published',
        aiAuthenticityScore: 96,
        verifiedVisitId: 101,
      },
    ],
    complaints: [
      {
        status: 'under_investigation',
        aiSeverity: 'high',
        aiCredibilityScore: 80,
        customerId: 'CUST-8841-9A2B',
      },
    ],
    documentVerificationStatus: 'verified',
  });

  assert.equal(rep.publicOverallRating, 4.75);
  assert.equal(rep.customerObservedCleanlinessAvg, 4);
  assert.equal(rep.hasOfficialSafetyCertification, true);
  assert.equal(rep.confirmedViolationCount, 0);
  // 4.75 + 0.15 verified doc boost = 4.90 (no penalty for 1 unverified complaint)
  assert.equal(rep.internalDiscoveryScore, 4.9);
});

test('parseAppRoute resolves all independent pages and dynamic entity routes accurately', () => {
  assert.deepEqual(parseAppRoute('/'), { page: 'home' });
  assert.deepEqual(parseAppRoute('/home'), { page: 'home' });
  for (const section of [
    'menu',
    'qr',
    'approval',
    'insights',
    'marketing',
    'help',
    'feedback',
    'stall',
  ]) {
    assert.deepEqual(parseAppRoute('/vendor/' + section), { page: 'vendor' });
  }
  assert.deepEqual(parseAppRoute('/menu'), { page: 'menu' });
  assert.deepEqual(parseAppRoute('/visits'), { page: 'visits' });
  assert.deepEqual(parseAppRoute('/help'), { page: 'help' });
  assert.deepEqual(parseAppRoute('/search'), { page: 'search' });
  assert.deepEqual(parseAppRoute('/profile'), { page: 'profile' });
  assert.deepEqual(parseAppRoute('/store/VEND-4012-7C9E'), {
    page: 'store',
    storeId: 'VEND-4012-7C9E',
  });
  assert.deepEqual(parseAppRoute('/product/12'), {
    page: 'product',
    productId: '12',
  });
  assert.deepEqual(parseAppRoute('/category/Vada%20Pav'), {
    page: 'category',
    categoryId: 'Vada Pav',
  });
  assert.deepEqual(parseAppRoute('/about'), {
    page: 'info',
    infoSlug: 'about',
  });
});

test('findProductWithVendor resolves product, parent store, variants, and related items', () => {
  const sampleVendors = [
    {
      vendorId: 'VEND-4012-7C9E',
      businessName: 'Shree Siddhivinayak Vada Pav Stall',
      menuItems: [
        {
          id: 101,
          name: 'Classic Masala Vada Pav',
          category: 'Vada Pav & Snacks',
          price: 18,
          isAvailable: true,
        },
        {
          id: 102,
          name: 'Cheese Vada Pav',
          category: 'Vada Pav & Snacks',
          price: 35,
          isAvailable: true,
        },
      ],
    },
  ];

  const found = findProductWithVendor(sampleVendors, '101');
  assert.ok(found);
  assert.equal(found.product.name, 'Classic Masala Vada Pav');
  assert.equal(found.vendor.vendorId, 'VEND-4012-7C9E');
  assert.equal(found.variants.length, 2);
  assert.equal(found.relatedProducts.length, 1);
  assert.equal(found.relatedProducts[0].item.id, 102);
});

test('Saved places, partner access and malformed links resolve without throwing', () => {
  assert.deepEqual(parseAppRoute('/saved/'), { page: 'saved' });
  assert.deepEqual(parseAppRoute('/partner-onboarding'), {
    page: 'partner_onboarding',
  });
  assert.deepEqual(parseAppRoute('/category/50%'), {
    page: 'category',
    categoryId: '50%',
  });
  for (const section of [
    'stalls',
    'documents',
    'reports',
    'reviews',
    'history',
    'help',
  ]) {
    assert.deepEqual(parseAppRoute('/admin/' + section), { page: 'admin' });
  }
  assert.deepEqual(parseAppRoute('/admin'), { page: 'admin' });
  assert.deepEqual(parseAppRoute('/vendor'), { page: 'vendor' });
  assert.deepEqual(parseAppRoute('/store/abc/route'), {
    page: 'store_route',
    storeId: 'abc',
  });
});
