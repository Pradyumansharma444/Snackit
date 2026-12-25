export interface MenuItemRecord {
  id: number;
  vendorId: string;
  name: string;
  category: string;
  description: string;
  price: number;
  isVeg: boolean;
  isAvailable: boolean;
  offerText?: string | null;
  imageUrl: string;
  searchSelectCount?: number;
  updatedAt?: string | Date;
}

export interface ReviewInputForReputation {
  tasteRating: number;
  cleanlinessRating: number;
  serviceRating: number;
  valueRating: number;
  overallRating: number;
  moderationStatus: string; // 'published' | 'quarantined' | 'rejected'
  aiAuthenticityScore: number;
  verifiedVisitId: number;
}

export interface ComplaintInputForReputation {
  status: string; // 'submitted' | 'under_investigation' | 'vendor_responded' | 'confirmed_violation' | 'dismissed' | 'resolved'
  aiSeverity: string; // 'low' | 'medium' | 'high' | 'critical'
  aiCredibilityScore: number;
  customerId: string;
}

export interface ReputationSummary {
  publicOverallRating: number;
  tasteAvg: number;
  customerObservedCleanlinessAvg: number;
  serviceAvg: number;
  valueAvg: number;
  verifiedReviewCount: number;
  quarantinedReviewCount: number;
  internalDiscoveryScore: number;
  confirmedViolationCount: number;
  hasOfficialSafetyCertification: boolean;
  reputationExplanation: string;
}

/**
 * Calculates great-circle distance between two coordinates in kilometers using Haversine formula.
 */
export function calculateHaversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371; // Earth radius in km
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(3));
}

export function calculateDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  return Math.round(
    calculateHaversineDistanceKm(lat1, lon1, lat2, lon2) * 1000
  );
}

export function estimateTravelMinutes(
  distanceKm: number,
  mode: 'WALKING' | 'DRIVING' = 'WALKING'
): number {
  if (distanceKm <= 0) return 1;
  // Walking ~4.8 km/h (12.5 min/km), city driving/two-wheeler ~22 km/h + 2 min buffer
  if (mode === 'WALKING') {
    return Math.max(1, Math.round(distanceKm * 12.5));
  }
  return Math.max(2, Math.round(distanceKm * 2.8 + 2));
}

/**
 * Formats a permanent unique ID generated once at registration.
 */
export function formatPermanentIdentityId(
  prefix: 'CUST' | 'VEND',
  rawUuid: string
): string {
  const cleaned = rawUuid.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const part1 = cleaned.slice(0, 4).padEnd(4, '0');
  const part2 = cleaned.slice(4, 8).padEnd(4, 'X');
  return `${prefix}-${part1}-${part2}`;
}

/**
 * Validates QR visit check-in anti-fraud rules:
 * 1. Valid customerId & vendorId
 * 2. Matching vendor QR token
 * 3. Geofence proximity check
 * 4. Cooldown protection against duplicate footfall inflation
 */
export function validateQrCheckInEligibility(params: {
  customerId: string | null | undefined;
  vendorId: string;
  scannedToken: string;
  expectedQrToken: string;
  customerLat: number;
  customerLng: number;
  vendorLat: number;
  vendorLng: number;
  geofenceRadiusMeters: number;
  cooldownMinutes: number;
  lastVisitTimestampMs: number | null;
  nowMs?: number;
}): {
  valid: boolean;
  distanceMeters: number;
  isWithinGeofence: boolean;
  reason?: string;
  errorCode?:
    | 'UNAUTHENTICATED'
    | 'INVALID_QR_TOKEN'
    | 'OUTSIDE_GEOFENCE'
    | 'COOLDOWN_ACTIVE';
} {
  const now = params.nowMs ?? Date.now();
  if (!params.customerId) {
    return {
      valid: false,
      distanceMeters: 0,
      isWithinGeofence: false,
      reason: 'Customer authentication is required to record a verified visit.',
      errorCode: 'UNAUTHENTICATED',
    };
  }

  if (
    !params.scannedToken ||
    params.scannedToken.trim() !== params.expectedQrToken.trim()
  ) {
    return {
      valid: false,
      distanceMeters: 0,
      isWithinGeofence: false,
      reason: 'Invalid or tampered vendor QR code token.',
      errorCode: 'INVALID_QR_TOKEN',
    };
  }

  const distanceMeters = calculateDistanceMeters(
    params.customerLat,
    params.customerLng,
    params.vendorLat,
    params.vendorLng
  );

  const isWithinGeofence = distanceMeters <= params.geofenceRadiusMeters;
  if (!isWithinGeofence) {
    return {
      valid: false,
      distanceMeters,
      isWithinGeofence: false,
      reason: `You are ${distanceMeters}m away from this vendor (geofence limit: ${params.geofenceRadiusMeters}m). Move closer to check in.`,
      errorCode: 'OUTSIDE_GEOFENCE',
    };
  }

  if (params.lastVisitTimestampMs !== null) {
    const elapsedMinutes = (now - params.lastVisitTimestampMs) / (1000 * 60);
    if (elapsedMinutes < params.cooldownMinutes) {
      const remaining = Math.ceil(params.cooldownMinutes - elapsedMinutes);
      return {
        valid: false,
        distanceMeters,
        isWithinGeofence: true,
        reason: `Duplicate check-in prevented to protect footfall accuracy. Please wait ${remaining} min before checking in again at this vendor.`,
        errorCode: 'COOLDOWN_ACTIVE',
      };
    }
  }

  return {
    valid: true,
    distanceMeters,
    isWithinGeofence: true,
  };
}

/**
 * Transparent reputation & internal search visibility calculation.
 * Never reduces vendor rating from a single unverified complaint; only validated,
 * visit-verified published reviews and confirmed policy violations influence reputation.
 */
export function calculateTransparentVendorReputation(params: {
  reviews: ReviewInputForReputation[];
  complaints: ComplaintInputForReputation[];
  documentVerificationStatus: string;
  manualPenaltyPoints?: number;
}): ReputationSummary {
  const validReviews = params.reviews.filter(
    (r) =>
      r.moderationStatus === 'published' &&
      r.verifiedVisitId > 0 &&
      r.aiAuthenticityScore >= 40
  );
  const quarantinedCount = params.reviews.filter(
    (r) => r.moderationStatus === 'quarantined'
  ).length;

  const hasOfficialSafetyCertification =
    params.documentVerificationStatus === 'verified';

  if (validReviews.length === 0) {
    return {
      publicOverallRating: 0,
      tasteAvg: 0,
      customerObservedCleanlinessAvg: 0,
      serviceAvg: 0,
      valueAvg: 0,
      verifiedReviewCount: 0,
      quarantinedReviewCount: quarantinedCount,
      internalDiscoveryScore: hasOfficialSafetyCertification ? 4.2 : 3.8,
      confirmedViolationCount: 0,
      hasOfficialSafetyCertification,
      reputationExplanation:
        'New store profile awaiting verified customer visit reviews.',
    };
  }

  const sum = validReviews.reduce(
    (acc, r) => ({
      taste: acc.taste + r.tasteRating,
      cleanliness: acc.cleanliness + r.cleanlinessRating,
      service: acc.service + r.serviceRating,
      value: acc.value + r.valueRating,
      overall: acc.overall + r.overallRating,
    }),
    { taste: 0, cleanliness: 0, service: 0, value: 0, overall: 0 }
  );

  const count = validReviews.length;
  const publicOverallRating = Number((sum.overall / count).toFixed(2));
  const tasteAvg = Number((sum.taste / count).toFixed(2));
  const customerObservedCleanlinessAvg = Number(
    (sum.cleanliness / count).toFixed(2)
  );
  const serviceAvg = Number((sum.service / count).toFixed(2));
  const valueAvg = Number((sum.value / count).toFixed(2));

  // Only confirmed violations or multiple independent high-credibility reports impact internal ranking
  const confirmedViolations = params.complaints.filter(
    (c) => c.status === 'confirmed_violation'
  );
  const uniqueIndependentHighSeverityCustomers = new Set(
    params.complaints
      .filter(
        (c) =>
          c.status !== 'dismissed' &&
          (c.aiSeverity === 'high' || c.aiSeverity === 'critical') &&
          c.aiCredibilityScore >= 75
      )
      .map((c) => c.customerId)
  );

  let penalty = params.manualPenaltyPoints ?? 0;
  if (confirmedViolations.length > 0) {
    penalty += confirmedViolations.length * 0.45;
  } else if (uniqueIndependentHighSeverityCustomers.size >= 3) {
    penalty += 0.3;
  }
  // Note: A single unverified complaint (size === 1, status !== 'confirmed_violation') incurs 0 penalty!

  const docBoost = hasOfficialSafetyCertification ? 0.15 : 0;
  const rawInternalScore = publicOverallRating + docBoost - penalty;
  const internalDiscoveryScore = Number(
    Math.max(1.0, Math.min(5.0, rawInternalScore)).toFixed(2)
  );

  let explanation = `Calculated from ${count} visit-verified customer review${count === 1 ? '' : 's'}.`;
  if (quarantinedCount > 0) {
    explanation += ` ${quarantinedCount} suspicious review(s) quarantined pending audit.`;
  }
  if (confirmedViolations.length > 0) {
    explanation += ` Adjusted by -${penalty.toFixed(2)} pts due to ${confirmedViolations.length} confirmed policy violation(s).`;
  } else {
    explanation += ` Unverified single complaints do not penalize public rating.`;
  }

  return {
    publicOverallRating,
    tasteAvg,
    customerObservedCleanlinessAvg,
    serviceAvg,
    valueAvg,
    verifiedReviewCount: count,
    quarantinedReviewCount: quarantinedCount,
    internalDiscoveryScore,
    confirmedViolationCount: confirmedViolations.length,
    hasOfficialSafetyCertification,
    reputationExplanation: explanation,
  };
}

/**
 * Heuristic baseline review authenticity analyzer (supports and backs up Gemini AI analysis).
 */
export function evaluateHeuristicReviewAuthenticity(params: {
  reviewText: string;
  tasteRating: number;
  cleanlinessRating: number;
  serviceRating: number;
  valueRating: number;
  hasVerifiedVisit: boolean;
  existingReviewsTextsForVendor: string[];
}): {
  authenticityScore: number;
  moderationStatus: 'published' | 'quarantined';
  flags: string[];
  summary: string;
} {
  const flags: string[] = [];
  let score = 95;

  if (!params.hasVerifiedVisit) {
    flags.push('MISSING_VERIFIED_VISIT');
    score -= 60;
  }

  const trimmed = params.reviewText.trim();
  if (trimmed.length < 8) {
    flags.push('LOW_EFFORT_TEXT');
    score -= 20;
  }

  // Check repetitive characters or spam tokens
  if (
    /(.)\1{5,}/i.test(trimmed) ||
    /(fake|spam|test1234|asdf)/i.test(trimmed)
  ) {
    flags.push('SPAM_OR_REPETITIVE_PATTERN');
    score -= 45;
  }

  // Check duplicate text across vendor reviews
  const normalized = trimmed.toLowerCase();
  const isDuplicate = params.existingReviewsTextsForVendor.some(
    (existing) =>
      existing.trim().toLowerCase() === normalized && normalized.length > 0
  );
  if (isDuplicate) {
    flags.push('DUPLICATE_CONTENT_DETECTED');
    score -= 50;
  }

  const finalScore = Math.max(5, Math.min(100, score));
  const moderationStatus = finalScore < 55 ? 'quarantined' : 'published';

  return {
    authenticityScore: finalScore,
    moderationStatus,
    flags,
    summary:
      flags.length === 0
        ? 'Verified visit confirmed; natural review pattern with consistent category ratings.'
        : `Flagged for moderation review: ${flags.join(', ')}`,
  };
}

/**
 * Checks if a vendor's menu timestamp is outdated (older than 14 days).
 */
export function isMenuTimestampOutdated(
  menuLastUpdatedAt: string | Date,
  nowMs: number = Date.now()
): { isOutdated: boolean; daysAgo: number } {
  const updatedMs = new Date(menuLastUpdatedAt).getTime();
  const daysAgo = Math.max(
    0,
    Math.floor((nowMs - updatedMs) / (1000 * 60 * 60 * 24))
  );
  return {
    isOutdated: daysAgo > 14,
    daysAgo,
  };
}

/**
 * Filters vendors based on food search query, category, max budget, max distance, open status, and pure veg.
 */
export function filterVendorsForDiscovery<
  T extends {
    vendorId: string;
    businessName: string;
    category: string;
    cuisine: string;
    isOpenNow: boolean;
    isPureVeg: boolean;
    latitude: number;
    longitude: number;
    menuItems: MenuItemRecord[];
    reputationScore?: number;
  },
>(
  vendorsList: T[],
  filters: {
    userLat: number;
    userLng: number;
    searchQuery?: string;
    categoryFilter?: string;
    minBudget?: number | null;
    maxBudget?: number | null;
    maxDistanceKm?: number | null;
    onlyOpenNow?: boolean;
    onlyPureVeg?: boolean;
    minRating?: number | null;
    sortBy?: 'relevance' | 'distance' | 'price_low' | 'rating';
  }
): Array<
  T & {
    distanceKm: number;
    walkingMinutes: number;
    drivingMinutes: number;
    matchingMenuItems: MenuItemRecord[];
    lowestMenuPrice: number | null;
  }
> {
  const query = (filters.searchQuery ?? '').trim().toLowerCase();
  const category = (filters.categoryFilter ?? '').trim().toLowerCase();

  const results = vendorsList
    .map((vendor) => {
      const distanceKm = calculateHaversineDistanceKm(
        filters.userLat,
        filters.userLng,
        vendor.latitude,
        vendor.longitude
      );
      const availableItems = vendor.menuItems.filter(
        (item) => item.isAvailable
      );

      // Filter menu items matching query and budget
      const vendorAddress = String((vendor as any).address || '').toLowerCase();
      const vendorLocality = String(
        (vendor as any).locality || ''
      ).toLowerCase();
      const vendorStallType = String(
        (vendor as any).stallType || ''
      ).toLowerCase();

      const matchingMenuItems = availableItems.filter((item) => {
        const matchesQuery =
          !query ||
          item.name.toLowerCase().includes(query) ||
          item.category.toLowerCase().includes(query) ||
          item.description.toLowerCase().includes(query) ||
          vendor.businessName.toLowerCase().includes(query) ||
          vendor.cuisine.toLowerCase().includes(query) ||
          vendor.category.toLowerCase().includes(query) ||
          vendorAddress.includes(query) ||
          vendorLocality.includes(query) ||
          vendorStallType.includes(query);

        const matchesMinBudget =
          filters.minBudget == null || item.price >= filters.minBudget;
        const matchesMaxBudget =
          filters.maxBudget == null || item.price <= filters.maxBudget;

        return matchesQuery && matchesMinBudget && matchesMaxBudget;
      });

      const lowestMenuPrice =
        availableItems.length > 0
          ? Math.min(...availableItems.map((i) => i.price))
          : null;

      return {
        ...vendor,
        distanceKm,
        walkingMinutes: estimateTravelMinutes(distanceKm, 'WALKING'),
        drivingMinutes: estimateTravelMinutes(distanceKm, 'DRIVING'),
        matchingMenuItems,
        lowestMenuPrice,
      };
    })
    .filter((v) => {
      if (
        filters.maxDistanceKm != null &&
        v.distanceKm > filters.maxDistanceKm
      ) {
        return false;
      }
      if (filters.onlyOpenNow && !v.isOpenNow) {
        return false;
      }
      if (filters.onlyPureVeg && !v.isPureVeg) {
        return false;
      }
      if (
        filters.minRating != null &&
        (v.reputationScore ?? 0) < filters.minRating
      ) {
        return false;
      }
      if (category && category !== 'all') {
        const matchesCat =
          v.category.toLowerCase().includes(category) ||
          v.cuisine.toLowerCase().includes(category) ||
          v.menuItems.some(
            (m) =>
              m.category.toLowerCase().includes(category) ||
              m.name.toLowerCase().includes(category)
          );
        if (!matchesCat) return false;
      }
      // If searchQuery or budget is specified, vendor must have at least one matching available menu item
      if (query || filters.minBudget != null || filters.maxBudget != null) {
        return v.matchingMenuItems.length > 0;
      }
      return true;
    });

  const sortBy = filters.sortBy ?? 'relevance';
  results.sort((a, b) => {
    if (sortBy === 'distance') return a.distanceKm - b.distanceKm;
    if (sortBy === 'price_low') {
      return (a.lowestMenuPrice ?? 9999) - (b.lowestMenuPrice ?? 9999);
    }
    if (sortBy === 'rating') {
      return (b.reputationScore ?? 0) - (a.reputationScore ?? 0);
    }
    // Default relevance: internal reputation score weighted with proximity
    const scoreA = (a.reputationScore ?? 4.0) - a.distanceKm * 0.25;
    const scoreB = (b.reputationScore ?? 4.0) - b.distanceKm * 0.25;
    return scoreB - scoreA;
  });

  return results;
}

/**
 * Keeps the continuous horizontal marquee offset seamlessly wrapped within [-singleSetWidth, 0)
 * so cloned review cards loop infinitely in either left (-1) or right (+1) direction without blank gaps.
 */
export function normalizeMarqueeOffset(
  offsetPx: number,
  singleSetWidthPx: number
): number {
  if (!Number.isFinite(singleSetWidthPx) || singleSetWidthPx <= 0) {
    return 0;
  }
  let wrapped = offsetPx % singleSetWidthPx;
  if (wrapped > 0) {
    wrapped -= singleSetWidthPx;
  }
  // Avoid -0
  return wrapped === 0 ? 0 : wrapped;
}

/**
 * Determines the continuous auto-scroll direction (-1 for moving left, +1 for moving right)
 * from a user's horizontal drag/swipe delta (deltaX = currentX - startX).
 */
export function resolveMarqueeDirectionFromDelta(
  deltaX: number,
  currentDirection: -1 | 1,
  thresholdPx: number = 4
): -1 | 1 {
  if (Math.abs(deltaX) < thresholdPx) {
    return currentDirection;
  }
  return deltaX < 0 ? -1 : 1;
}

export type InfoPageSlug =
  | 'about'
  | 'terms'
  | 'privacy'
  | 'team'
  | 'locations'
  | 'contact'
  | 'pricing'
  | 'how-it-works'
  | 'faq';

export type AppRouteMatch =
  | { page: 'home' }
  | { page: 'menu' }
  | { page: 'saved' }
  | { page: 'visits' }
  | { page: 'help' }
  | { page: 'search' }
  | { page: 'profile' }
  | { page: 'vendor' }
  | { page: 'admin' }
  | { page: 'partner_onboarding' }
  | { page: 'store'; storeId: string }
  | { page: 'store_route'; storeId: string }
  | { page: 'product'; productId: string }
  | { page: 'category'; categoryId: string }
  | { page: 'info'; infoSlug: InfoPageSlug };

/**
 * Parses a browser pathname into an independent application route.
 */
function decodeSegment(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function parseAppRoute(pathname: string): AppRouteMatch {
  const raw = (pathname || '').replace(/^\/+|\/+$/g, '').trim();
  const lower = raw.toLowerCase();

  if (!raw || lower === 'home') {
    return { page: 'home' };
  }
  if (
    /^vendor\/(menu|qr|insights|feedback|stall|approval|marketing|help)$/.test(
      lower
    ) ||
    lower === 'vendor' ||
    lower === 'vendor-dashboard' ||
    lower === 'vendor_dashboard' ||
    lower === 'partner-dashboard' ||
    lower === 'partner_dashboard' ||
    lower === 'merchant'
  ) {
    return { page: 'vendor' };
  }
  if (
    /^admin\/(stalls|documents|reports|reviews|history|help)$/.test(lower) ||
    lower === 'admin' ||
    lower === 'admin-dashboard' ||
    lower === 'admin_dashboard' ||
    lower === 'governance'
  ) {
    return { page: 'admin' };
  }
  if (
    lower === 'partner' ||
    lower === 'partner-onboarding' ||
    lower === 'partner_onboarding' ||
    lower === 'onboard' ||
    lower === 'onboarding' ||
    lower === 'become-a-partner'
  ) {
    return { page: 'partner_onboarding' };
  }
  if (lower === 'saved') return { page: 'saved' };
  if (lower === 'menu') {
    return { page: 'menu' };
  }
  if (lower === 'visits') {
    return { page: 'visits' };
  }
  if (lower === 'help') {
    return { page: 'help' };
  }
  if (lower === 'search') {
    return { page: 'search' };
  }
  if (lower === 'profile' || lower === 'account') {
    return { page: 'profile' };
  }

  // Info pages (/about, /terms, /privacy, /team, /locations, /contact, /pricing, /how-it-works, /faq)
  if (lower === 'about' || lower === 'about-us') {
    return { page: 'info', infoSlug: 'about' };
  }
  if (lower === 'terms' || lower === 'term' || lower === 'terms-of-service') {
    return { page: 'info', infoSlug: 'terms' };
  }
  if (lower === 'privacy' || lower === 'privacy-policy') {
    return { page: 'info', infoSlug: 'privacy' };
  }
  if (lower === 'team' || lower === 'our-team') {
    return { page: 'info', infoSlug: 'team' };
  }
  if (lower === 'locations') {
    return { page: 'info', infoSlug: 'locations' };
  }
  if (lower === 'contact' || lower === 'contact-us') {
    return { page: 'info', infoSlug: 'contact' };
  }
  if (lower === 'pricing') {
    return { page: 'info', infoSlug: 'pricing' };
  }
  if (lower === 'how-it-works') {
    return { page: 'info', infoSlug: 'how-it-works' };
  }
  if (lower === 'faq' || lower === 'faqs') {
    return { page: 'info', infoSlug: 'faq' };
  }

  // Dynamic routes: /store/:storeId, /route/:storeId, /product/:productId, /category/:categoryId
  if (lower.startsWith('store/')) {
    const rest = raw.slice('store/'.length);
    if (rest.toLowerCase().endsWith('/route')) {
      const storeId = decodeSegment(rest.slice(0, -'/route'.length));
      return { page: 'store_route', storeId: storeId || 'VEND-4012-7C9E' };
    }
    const storeId = decodeSegment(rest.split('/')[0] || '');
    return { page: 'store', storeId: storeId || 'VEND-4012-7C9E' };
  }

  if (lower.startsWith('route/')) {
    const storeId = decodeSegment(
      raw.slice('route/'.length).split('/')[0] || ''
    );
    return { page: 'store_route', storeId: storeId || 'VEND-4012-7C9E' };
  }

  if (lower.startsWith('product/')) {
    const productId = decodeSegment(
      raw.slice('product/'.length).split('/')[0] || ''
    );
    return { page: 'product', productId };
  }

  if (lower.startsWith('category/')) {
    const categoryId = decodeSegment(raw.slice('category/'.length));
    return { page: 'category', categoryId: categoryId || 'all' };
  }

  return { page: 'home' };
}

/**
 * Resolves a product by its ID across the loaded vendor list and returns its parent store,
 * store-level variants, and related products from existing database data.
 */
export function findProductWithVendor(
  vendorsList: any[],
  productIdParam: string | number
): {
  product: any;
  vendor: any;
  variants: any[];
  relatedProducts: Array<{ item: any; vendor: any }>;
} | null {
  const target = String(productIdParam).trim();
  if (!target) return null;

  let matchedProduct: any = null;
  let matchedVendor: any = null;

  for (const vendor of vendorsList) {
    const items: any[] = vendor.menuItems || [];
    for (const item of items) {
      if (
        String(item.id) === target ||
        String(item.name).toLowerCase() === target.toLowerCase()
      ) {
        matchedProduct = item;
        matchedVendor = vendor;
        break;
      }
    }
    if (matchedProduct) break;
  }

  if (!matchedProduct || !matchedVendor) {
    return null;
  }

  const vendorItems: any[] = matchedVendor.menuItems || [];
  // Variants: all items in the same category at this store (including the selected item)
  const variants = vendorItems.filter(
    (m) =>
      String(m.category || '').toLowerCase() ===
      String(matchedProduct.category || '').toLowerCase()
  );

  // Related products: other dishes from the same store first, then dishes in the same category from nearby stores
  const relatedProducts: Array<{ item: any; vendor: any }> = [];
  for (const m of vendorItems) {
    if (String(m.id) !== String(matchedProduct.id)) {
      relatedProducts.push({ item: m, vendor: matchedVendor });
    }
  }

  for (const v of vendorsList) {
    if (v.vendorId === matchedVendor.vendorId) continue;
    for (const m of v.menuItems || []) {
      if (
        m.isAvailable !== false &&
        (String(m.category || '')
          .toLowerCase()
          .includes(String(matchedProduct.category || '').toLowerCase()) ||
          relatedProducts.length < 6)
      ) {
        relatedProducts.push({ item: m, vendor: v });
      }
      if (relatedProducts.length >= 8) break;
    }
    if (relatedProducts.length >= 8) break;
  }

  return {
    product: matchedProduct,
    vendor: matchedVendor,
    variants,
    relatedProducts: relatedProducts.slice(0, 8),
  };
}
