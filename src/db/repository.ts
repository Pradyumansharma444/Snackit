import crypto from 'node:crypto';
import { eq, and, desc, inArray, ne } from 'drizzle-orm';
import { db, createPool } from './index.ts';
import {
  users,
  customerProfiles,
  vendors,
  menuItems,
  verifiedVisits,
  reviews,
  reviewAuditHistory,
  complaints,
  vendorDocuments,
  savedFavourites,
  vendorEngagementEvents,
} from './schema.ts';
import {
  formatPermanentIdentityId,
  calculateTransparentVendorReputation,
  validateQrCheckInEligibility,
} from '../utils/platformLogic.ts';
import {
  analyzeReviewWithGemini,
  analyzeComplaintWithGemini,
} from '../lib/gemini-intelligence.ts';

export async function getIdentityForUser(userId: number) {
  try {
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    if (!user) return null;

    const [custProfile] = await db
      .select()
      .from(customerProfiles)
      .where(eq(customerProfiles.userId, user.id))
      .limit(1);

    const [vendProfile] = await db
      .select({ vendorId: vendors.vendorId })
      .from(vendors)
      .where(eq(vendors.ownerUserId, user.id))
      .limit(1);

    return {
      user: {
        uid: user.uid,
        name: user.name,
        email: user.email,
        phone: user.phone,
        age: user.age,
        role: user.role,
        onboardingCompleted: user.onboardingCompleted,
      },
      customerId:
        user.role === 'customer' ? (custProfile?.customerId ?? null) : null,
      customerProfile:
        user.role === 'customer' && custProfile
          ? {
              preferredBudgetMax: custProfile.preferredBudgetMax,
              dietaryPreference: custProfile.dietaryPreference,
            }
          : null,
      vendorId: user.role === 'vendor' ? (vendProfile?.vendorId ?? null) : null,
    };
  } catch (error) {
    throw new Error('Failed to retrieve user identity profile.', {
      cause: error,
    });
  }
}

export async function registerOrLoginAccount(params: {
  uid: string;
  email: string;
  name: string;
  phone?: string;
  age?: number;
  role: 'customer' | 'vendor';
  onboardingCompleted?: boolean;
  businessDetails?: {
    businessName: string;
    stallType?: string;
    category: string;
    cuisine: string;
    description: string;
    address: string;
    locality: string;
    latitude: number;
    longitude: number;
    openingTime?: string;
    closingTime?: string;
    isPureVeg: boolean;
    fssaiNumber?: string;
    aadhaarNumber?: string;
    panNumber?: string;
    kycVerificationMethod?: 'digilocker' | 'manual';
    legalTermsAccepted?: boolean;
  };
}) {
  const registered = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(users)
      .where(eq(users.uid, params.uid))
      .limit(1)
      .for('update');
    if (existing?.accountStatus === 'suspended')
      throw new Error('Account suspended');
    if (existing && (params.role !== 'vendor' || existing.role !== 'customer'))
      return existing;
    const fields = {
      name: params.name.trim() || 'Snackit User',
      phone: params.phone || null,
      age: params.age || null,
      role: params.role,
      onboardingCompleted: !!params.onboardingCompleted,
    };
    const [user] = existing
      ? await tx
          .update(users)
          .set(fields)
          .where(eq(users.id, existing.id))
          .returning()
      : await tx
          .insert(users)
          .values({
            ...fields,
            uid: params.uid,
            email: params.email.toLowerCase().trim(),
          })
          .returning();
    if (params.role === 'customer') {
      await tx.insert(customerProfiles).values({
        customerId: formatPermanentIdentityId('CUST', crypto.randomUUID()),
        userId: user.id,
      });
    } else {
      const details = params.businessDetails!;
      const vendorId = formatPermanentIdentityId('VEND', crypto.randomUUID());
      await tx.insert(vendors).values({
        vendorId,
        ownerUserId: user.id,
        businessName: details.businessName.trim(),
        stallType: details.stallType,
        category: details.category,
        cuisine: details.cuisine,
        description: details.description,
        address: details.address.trim(),
        locality: details.locality,
        latitude: details.latitude,
        longitude: details.longitude,
        openingTime: details.openingTime,
        closingTime: details.closingTime,
        isPureVeg: details.isPureVeg,
        phone: params.phone!,
        isOpenNow: false,
        coverImageUrl: 'vada_pav',
        qrTokenSecret: crypto.randomUUID(),
        legalTermsAccepted: details.legalTermsAccepted,
        fssaiNumber: details.fssaiNumber,
        kycVerificationMethod: 'manual',
        identityVerificationStatus: 'pending',
        documentVerificationStatus: 'pending',
      });
      await tx.insert(vendorDocuments).values({
        vendorId,
        documentType: 'fssai_registration',
        documentNumber: details.fssaiNumber!,
        documentUrl: 'https://foscos.fssai.gov.in/',
        status: 'pending',
      });
    }
    return user;
  });
  return getIdentityForUser(registered.id);
}

export async function completeCustomerProfileOnboarding(params: {
  userId: number;
  name: string;
  age: number;
  preferredBudgetMax?: number;
  dietaryPreference?: string;
}) {
  try {
    await db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({
          name: params.name.trim(),
          age: params.age,
          onboardingCompleted: true,
        })
        .where(eq(users.id, params.userId));

      if (params.preferredBudgetMax || params.dietaryPreference) {
        await tx
          .update(customerProfiles)
          .set({
            ...(params.preferredBudgetMax
              ? { preferredBudgetMax: params.preferredBudgetMax }
              : {}),
            ...(params.dietaryPreference
              ? { dietaryPreference: params.dietaryPreference }
              : {}),
          })
          .where(eq(customerProfiles.userId, params.userId));
      }
    });
    return await getIdentityForUser(params.userId);
  } catch (error) {
    throw new Error('Failed to save customer onboarding details.', {
      cause: error,
    });
  }
}

export async function getAllVendorsWithDetails(customerId?: string | null) {
  try {
    const [
      allVendors,
      allMenus,
      allReviews,
      allComplaints,
      allVisits,
      customers,
      allFavs,
    ] = await Promise.all([
      db
        .select()
        .from(vendors)
        .where(
          and(
            inArray(
              vendors.ownerUserId,
              db
                .select({ id: users.id })
                .from(users)
                .where(
                  and(
                    eq(users.role, 'vendor'),
                    ne(users.accountStatus, 'suspended')
                  )
                )
            ),
            eq(vendors.identityVerificationStatus, 'verified'),
            eq(vendors.documentVerificationStatus, 'verified')
          )
        ),
      db.select().from(menuItems),
      db.select().from(reviews).orderBy(desc(reviews.updatedAt)),
      db
        .select({
          vendorId: complaints.vendorId,
          status: complaints.status,
          aiSeverity: complaints.aiSeverity,
          aiCredibilityScore: complaints.aiCredibilityScore,
          customerId: complaints.customerId,
        })
        .from(complaints),
      db
        .select({
          vendorId: verifiedVisits.vendorId,
          customerId: verifiedVisits.customerId,
          visitedAt: verifiedVisits.visitedAt,
        })
        .from(verifiedVisits)
        .orderBy(desc(verifiedVisits.visitedAt)),
      db
        .select({ customerId: customerProfiles.customerId, name: users.name })
        .from(customerProfiles)
        .innerJoin(users, eq(users.id, customerProfiles.userId)),
      customerId
        ? db
            .select({ vendorId: savedFavourites.vendorId })
            .from(savedFavourites)
            .where(eq(savedFavourites.customerId, customerId))
        : [],
    ]);
    const customerNameMap = new Map(
      customers.map((c) => [c.customerId, c.name])
    );
    const favVendorSet = new Set(allFavs.map((f) => f.vendorId));

    return allVendors.map((v) => {
      const vMenus = allMenus.filter((m) => m.vendorId === v.vendorId);
      const vReviews = allReviews.filter((r) => r.vendorId === v.vendorId);
      const vComplaints = allComplaints.filter(
        (c) => c.vendorId === v.vendorId
      );

      const vVisits = allVisits.filter((vis) => vis.vendorId === v.vendorId);

      const reputation = calculateTransparentVendorReputation({
        reviews: vReviews,
        complaints: vComplaints,
        documentVerificationStatus: v.documentVerificationStatus,
        manualPenaltyPoints: v.rankingPenaltyPoints,
      });

      const customerVisitsAtVendor = customerId
        ? vVisits.filter((vis) => vis.customerId === customerId)
        : [];
      const customerActiveReview = customerId
        ? (vReviews.find((r) => r.customerId === customerId) ?? null)
        : null;

      return {
        vendorId: v.vendorId,
        businessName: v.businessName,
        category: v.category,
        cuisine: v.cuisine,
        locality: v.locality,
        latitude: v.latitude,
        longitude: v.longitude,
        description: v.description,
        address: v.address,
        stallType: v.stallType,
        openingTime: v.openingTime,
        closingTime: v.closingTime,
        isOpenNow: v.isOpenNow,
        isPureVeg: v.isPureVeg && vMenus.every((dish) => dish.isVeg),
        coverImageUrl: v.coverImageUrl,
        geofenceRadiusMeters: v.geofenceRadiusMeters,
        customerWarningBanner: v.customerWarningBanner,
        menuLastUpdatedAt: v.menuLastUpdatedAt,
        documentVerificationStatus: v.documentVerificationStatus,
        reputationScore:
          reputation.verifiedReviewCount > 0
            ? reputation.internalDiscoveryScore
            : v.reputationScore,
        reputation,
        menuItems: vMenus,

        verifiedVisitCount: vVisits.length,
        isFavourite: favVendorSet.has(v.vendorId),
        customerEligibility: {
          hasVerifiedVisit: customerVisitsAtVendor.length > 0,
          verifiedVisitCount: customerVisitsAtVendor.length,
          latestVisit: customerVisitsAtVendor[0]?.visitedAt ?? null,
          existingReview: customerActiveReview
            ? {
                reviewText: customerActiveReview.reviewText,
                photoUrl: customerActiveReview.photoUrl,
                tasteRating: customerActiveReview.tasteRating,
                cleanlinessRating: customerActiveReview.cleanlinessRating,
                serviceRating: customerActiveReview.serviceRating,
                valueRating: customerActiveReview.valueRating,
              }
            : null,
        },
        reviews: vReviews
          .filter((r) => r.moderationStatus === 'published')
          .map((r) => ({
            id: r.id,
            reviewText: r.reviewText,
            overallRating: r.overallRating,
            photoUrl: r.photoUrl,
            vendorReply: r.vendorReply,
            updatedAt: r.updatedAt,
            customerName:
              customerNameMap.get(r.customerId) ?? 'Verified Customer',
          })),
      };
    });
  } catch (error) {
    throw new Error('Failed to load vendor discovery data.', { cause: error });
  }
}

export async function recordVendorEngagement(params: {
  vendorId: string;
  customerId?: string | null;
  eventType: 'profile_view' | 'search_hit' | 'direction_request';
  searchQuery?: string;
}) {
  try {
    await db.insert(vendorEngagementEvents).values({
      vendorId: params.vendorId,
      customerId: params.customerId ?? null,
      eventType: params.eventType,
      searchQuery: params.searchQuery ?? null,
    });
  } catch (error) {}
}

// A printable code scoped to the selected stall. Never use it as an account credential.
export function stallCode(vendorId:string,secret:string) {
 const value=crypto.createHmac('sha256',secret).update('snackit:visit:'+vendorId).digest().readUInt32BE(0);
 return String(value%10000).padStart(4,'0');
}

export async function verifyAndRecordQrVisit(params: {
  customerId: string;
  vendorId: string;
  qrToken?: string;
  manualCode?:string;
  customerLat: number;
  customerLng: number;
}) {
  try {
    const [vendor] = await db
      .select()
      .from(vendors)
      .where(eq(vendors.vendorId, params.vendorId))
      .limit(1);

    if (!vendor) {
      throw new Error('Vendor not found.');
    }

    // A printable QR can be prepared before publication. Only listed stalls accept visits.
    const [owner] = await db
      .select({ status: users.accountStatus, role: users.role })
      .from(users)
      .where(eq(users.id, vendor.ownerUserId))
      .limit(1);
    if (
      !owner ||
      owner.role !== 'vendor' ||
      owner.status === 'suspended' ||
      vendor.identityVerificationStatus !== 'verified' ||
      vendor.documentVerificationStatus !== 'verified'
    ) {
      return {
        success: false,
        errorCode: 'STALL_UNPUBLISHED',
        message: 'This stall is not accepting check-ins yet.',
      };
    }
    const previousVisits = await db
      .select()
      .from(verifiedVisits)
      .where(
        and(
          eq(verifiedVisits.customerId, params.customerId),
          eq(verifiedVisits.vendorId, params.vendorId)
        )
      )
      .orderBy(desc(verifiedVisits.visitedAt))
      .limit(1);

    const lastVisitMs =
      previousVisits.length > 0
        ? new Date(previousVisits[0].visitedAt).getTime()
        : null;

    const validation = validateQrCheckInEligibility({
      customerId: params.customerId,
      vendorId: vendor.vendorId,
      scannedToken: params.manualCode ?? params.qrToken ?? '',
      expectedQrToken: params.manualCode !== undefined ? stallCode(vendor.vendorId,vendor.qrTokenSecret) : vendor.qrTokenSecret,
      customerLat: params.customerLat,
      customerLng: params.customerLng,
      vendorLat: vendor.latitude,
      vendorLng: vendor.longitude,
      geofenceRadiusMeters: vendor.geofenceRadiusMeters,
      cooldownMinutes: vendor.checkInCooldownMinutes,
      lastVisitTimestampMs: lastVisitMs,
    });

    if (!validation.valid) {
      return {
        success: false,
        errorCode: validation.errorCode,
        message: params.manualCode && validation.errorCode==='INVALID_QR_TOKEN' ? 'Incorrect stall code. Check the four digits on this stall’s stand.' : validation.reason,
        distanceMeters: validation.distanceMeters,
      };
    }

    const visitCode = `VISIT-${crypto
      .randomBytes(3)
      .toString('hex')
      .toUpperCase()}`;

    const [createdVisit] = await db
      .insert(verifiedVisits)
      .values({
        visitCode,
        customerId: params.customerId,
        vendorId: vendor.vendorId,
        // Preserve the existing NOT NULL audit field without copying a reusable QR secret.
        qrTokenUsed: 'verified',
        distanceMetersAtScan: validation.distanceMeters,
        isGeofenceVerified: true,
        verificationMethod: params.manualCode ? 'code_plus_gps':'qr_plus_gps',
      })
      .returning();

    return {
      success: true,
      greeting: `Thank you for visiting ${vendor.businessName}!`,
      visit: {
        visitCode: createdVisit.visitCode,
        visitedAt: createdVisit.visitedAt,
      },
      distanceMeters: validation.distanceMeters,
    };
  } catch (error) {
    throw new Error('Failed to verify QR visit check-in.', { cause: error });
  }
}

export async function submitOrUpdateVerifiedReview(params: {
  customerId: string;
  vendorId: string;
  tasteRating: number;
  cleanlinessRating: number;
  serviceRating: number;
  valueRating: number;
  reviewText: string;
  photoUrl?: string | null;
}) {
  try {
    // 1. Check that customer has at least one verified visit at this vendor
    const customerVisits = await db
      .select()
      .from(verifiedVisits)
      .where(
        and(
          eq(verifiedVisits.customerId, params.customerId),
          eq(verifiedVisits.vendorId, params.vendorId)
        )
      )
      .orderBy(desc(verifiedVisits.visitedAt));

    if (customerVisits.length === 0) {
      return {
        success: false,
        error:
          'Review eligibility requires a completed verified QR visit at this vendor first.',
      };
    }

    const latestVisit = customerVisits[0];

    const [vendor] = await db
      .select()
      .from(vendors)
      .where(eq(vendors.vendorId, params.vendorId))
      .limit(1);

    if (!vendor) {
      return { success: false, error: 'Vendor not found.' };
    }

    // 2. Check existing reviews for this vendor (excluding this customer's own prior text)
    const vendorReviews = await db
      .select()
      .from(reviews)
      .where(eq(reviews.vendorId, params.vendorId));

    const existingCustomerReview = vendorReviews.find(
      (r) => r.customerId === params.customerId
    );
    const otherReviewTexts = vendorReviews
      .filter((r) => r.customerId !== params.customerId)
      .map((r) => r.reviewText);

    // 3. Run AI Review Intelligence
    const aiAnalysis = await analyzeReviewWithGemini({
      vendorName: vendor.businessName,
      reviewText: params.reviewText,
      tasteRating: params.tasteRating,
      cleanlinessRating: params.cleanlinessRating,
      serviceRating: params.serviceRating,
      valueRating: params.valueRating,
      hasVerifiedVisit: true,
      distanceMetersAtScan: latestVisit.distanceMetersAtScan,
      existingReviewTexts: otherReviewTexts,
    });

    const overallRating = Number(
      (
        (params.tasteRating +
          params.cleanlinessRating +
          params.serviceRating +
          params.valueRating) /
        4
      ).toFixed(2)
    );

    let savedReview;
    let wasUpdated = false;

    // 4. Enforce single active review per (customer_id, vendor_id) — update existing instead of creating duplicate!
    if (existingCustomerReview) {
      wasUpdated = true;
      await db.insert(reviewAuditHistory).values({
        reviewId: existingCustomerReview.id,
        customerId: params.customerId,
        vendorId: params.vendorId,
        previousOverallRating: existingCustomerReview.overallRating,
        previousReviewText: existingCustomerReview.reviewText,
        newOverallRating: overallRating,
        newReviewText: params.reviewText.trim(),
      });

      const [updated] = await db
        .update(reviews)
        .set({
          verifiedVisitId: latestVisit.id,
          tasteRating: params.tasteRating,
          cleanlinessRating: params.cleanlinessRating,
          serviceRating: params.serviceRating,
          valueRating: params.valueRating,
          overallRating,
          reviewText: params.reviewText.trim(),
          photoUrl: params.photoUrl ?? existingCustomerReview.photoUrl,
          moderationStatus: aiAnalysis.moderationStatus,
          aiAuthenticityScore: aiAnalysis.authenticityScore,
          aiFlags: JSON.stringify(aiAnalysis.flags),
          aiModerationNote: aiAnalysis.moderationNote,
          revisionCount: existingCustomerReview.revisionCount + 1,
          updatedAt: new Date(),
        })
        .where(eq(reviews.id, existingCustomerReview.id))
        .returning();

      savedReview = updated;
    } else {
      const reviewCode = `REV-${crypto
        .randomBytes(3)
        .toString('hex')
        .toUpperCase()}`;
      const [inserted] = await db
        .insert(reviews)
        .values({
          reviewCode,
          customerId: params.customerId,
          vendorId: params.vendorId,
          verifiedVisitId: latestVisit.id,
          tasteRating: params.tasteRating,
          cleanlinessRating: params.cleanlinessRating,
          serviceRating: params.serviceRating,
          valueRating: params.valueRating,
          overallRating,
          reviewText: params.reviewText.trim(),
          photoUrl: params.photoUrl ?? null,
          moderationStatus: aiAnalysis.moderationStatus,
          aiAuthenticityScore: aiAnalysis.authenticityScore,
          aiFlags: JSON.stringify(aiAnalysis.flags),
          aiModerationNote: aiAnalysis.moderationNote,
          revisionCount: 1,
        })
        .returning();

      savedReview = inserted;
    }

    // Recalculate vendor reputation score
    await recalculateAndPersistVendorReputation(params.vendorId);

    return {
      success: true,
      wasUpdated,
      review: savedReview,
      aiAnalysis,
    };
  } catch (error) {
    throw new Error('Failed to submit verified review.', { cause: error });
  }
}

export async function submitCustomerComplaint(params: {
  customerId: string;
  vendorId: string;
  category: string;
  title: string;
  description: string;
  evidencePhotoUrl?: string | null;
}) {
  try {
    const [vendor] = await db
      .select()
      .from(vendors)
      .where(eq(vendors.vendorId, params.vendorId))
      .limit(1);

    if (!vendor) {
      throw new Error('Vendor not found.');
    }

    const customerVisits = await db
      .select()
      .from(verifiedVisits)
      .where(
        and(
          eq(verifiedVisits.customerId, params.customerId),
          eq(verifiedVisits.vendorId, params.vendorId)
        )
      )
      .orderBy(desc(verifiedVisits.visitedAt))
      .limit(1);

    const priorComplaints = await db
      .select()
      .from(complaints)
      .where(eq(complaints.vendorId, params.vendorId));

    const aiIntel = await analyzeComplaintWithGemini({
      vendorName: vendor.businessName,
      category: params.category,
      title: params.title,
      description: params.description,
      hasVerifiedVisit: customerVisits.length > 0,
      hasEvidencePhoto: Boolean(params.evidencePhotoUrl),
      previousComplaintsSummary: priorComplaints.map((c) => ({
        category: c.category,
        status: c.status,
        customerId: c.customerId,
      })),
    });

    const complaintCode = `CMP-${crypto
      .randomBytes(3)
      .toString('hex')
      .toUpperCase()}`;

    const [created] = await db
      .insert(complaints)
      .values({
        complaintCode,
        customerId: params.customerId,
        vendorId: params.vendorId,
        verifiedVisitId: customerVisits[0]?.id ?? null,
        category: params.category,
        title: params.title.trim(),
        description: params.description.trim(),
        evidencePhotoUrl: params.evidencePhotoUrl ?? null,
        aiSeverity: aiIntel.severity,
        aiCredibilityScore: aiIntel.credibilityScore,
        aiPatternAnalysis: aiIntel.patternAnalysis,
        aiRecommendation: aiIntel.recommendation,
        status: 'under_investigation',
      })
      .returning();

    // Note: Unverified complaints do NOT automatically destroy vendor ratings.
    // If high/critical severity, mark vendor investigationStatus as 'under_review' for Admin without slashing rating.
    if (aiIntel.severity === 'high' || aiIntel.severity === 'critical') {
      await db
        .update(vendors)
        .set({
          investigationStatus:
            vendor.investigationStatus === 'penalized'
              ? 'penalized'
              : 'under_review',
        })
        .where(eq(vendors.vendorId, params.vendorId));
    }

    return {
      success: true,
      complaint: created,
      aiIntel,
    };
  } catch (error) {
    throw new Error('Failed to submit customer complaint.', { cause: error });
  }
}

export async function recalculateAndPersistVendorReputation(vendorId: string) {
  try {
    const [vendor] = await db
      .select()
      .from(vendors)
      .where(eq(vendors.vendorId, vendorId))
      .limit(1);
    if (!vendor) return null;

    const vReviews = await db
      .select()
      .from(reviews)
      .where(eq(reviews.vendorId, vendorId));
    const vComplaints = await db
      .select()
      .from(complaints)
      .where(eq(complaints.vendorId, vendorId));

    const rep = calculateTransparentVendorReputation({
      reviews: vReviews,
      complaints: vComplaints,
      documentVerificationStatus: vendor.documentVerificationStatus,
      manualPenaltyPoints: vendor.rankingPenaltyPoints,
    });

    await db
      .update(vendors)
      .set({
        reputationScore: rep.internalDiscoveryScore,
      })
      .where(eq(vendors.vendorId, vendorId));

    return rep;
  } catch (error) {
    return null;
  }
}

export async function getVendorDashboardAnalytics(vendorId: string) {
  try {
    const [vendor] = await db
      .select()
      .from(vendors)
      .where(eq(vendors.vendorId, vendorId))
      .limit(1);

    if (!vendor) {
      throw new Error('Vendor not found.');
    }

    const [visits, vReviews, vComplaints, vMenus, vDocs, engagements] =
      await Promise.all([
        db
          .select({
            id: verifiedVisits.id,
            visitCode: verifiedVisits.visitCode,
            visitedAt: verifiedVisits.visitedAt,
            customerId: verifiedVisits.customerId,
            distanceMetersAtScan: verifiedVisits.distanceMetersAtScan,
          })
          .from(verifiedVisits)
          .where(eq(verifiedVisits.vendorId, vendorId))
          .orderBy(desc(verifiedVisits.visitedAt)),
        db
          .select()
          .from(reviews)
          .where(eq(reviews.vendorId, vendorId))
          .orderBy(desc(reviews.updatedAt)),
        db
          .select()
          .from(complaints)
          .where(eq(complaints.vendorId, vendorId))
          .orderBy(desc(complaints.createdAt)),
        db.select().from(menuItems).where(eq(menuItems.vendorId, vendorId)),
        db
          .select()
          .from(vendorDocuments)
          .where(eq(vendorDocuments.vendorId, vendorId)),
        db
          .select({ eventType: vendorEngagementEvents.eventType })
          .from(vendorEngagementEvents)
          .where(eq(vendorEngagementEvents.vendorId, vendorId)),
      ]);

    const nowMs = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;

    const dailyFootfall = visits.filter(
      (v) => nowMs - new Date(v.visitedAt).getTime() <= dayMs
    ).length;
    const weeklyFootfall = visits.filter(
      (v) => nowMs - new Date(v.visitedAt).getTime() <= 7 * dayMs
    ).length;
    const monthlyFootfall = visits.filter(
      (v) => nowMs - new Date(v.visitedAt).getTime() <= 30 * dayMs
    ).length;

    const visitCountByCustomer: Record<string, number> = {};
    for (const v of visits) {
      visitCountByCustomer[v.customerId] =
        (visitCountByCustomer[v.customerId] ?? 0) + 1;
    }
    const uniqueCustomers = Object.keys(visitCountByCustomer).length;
    const returningCustomers = Object.values(visitCountByCustomer).filter(
      (count) => count > 1
    ).length;

    const profileViews = engagements.filter(
      (e) => e.eventType === 'profile_view'
    ).length;
    const searchHits = engagements.filter(
      (e) => e.eventType === 'search_hit'
    ).length;
    const directionRequests = engagements.filter(
      (e) => e.eventType === 'direction_request'
    ).length;

    const reputation = calculateTransparentVendorReputation({
      reviews: vReviews,
      complaints: vComplaints,
      documentVerificationStatus: vendor.documentVerificationStatus,
      manualPenaltyPoints: vendor.rankingPenaltyPoints,
    });

    return {
      vendor,
      reputation,
      footfallMetrics: {
        totalVerifiedVisits: visits.length,
        uniqueVisitingCustomers: uniqueCustomers,
        returningCustomers,
        dailyFootfall,
        weeklyFootfall,
        monthlyFootfall,
        recentVisits: visits
          .slice(0, 15)
          .map(({ id, visitCode, visitedAt, distanceMetersAtScan }) => ({
            id,
            visitCode,
            visitedAt,
            distanceMetersAtScan,
          })),
      },
      engagementMetrics: {
        profileViews,
        searchHits,
        directionRequests,
      },
      menuItems: vMenus,
      reviews: vReviews.map(
        ({ id, reviewCode, overallRating, reviewText, vendorReply }) => ({
          id,
          reviewCode,
          overallRating,
          reviewText,
          vendorReply,
        })
      ),
      complaints: vComplaints.map(
        ({
          id,
          complaintCode,
          category,
          aiSeverity,
          title,
          description,
          aiPatternAnalysis,
          vendorResponse,
          status,
        }) => ({
          id,
          complaintCode,
          category,
          aiSeverity,
          title,
          description,
          aiPatternAnalysis,
          vendorResponse,
          status,
        })
      ),
      documents: vDocs,
    };
  } catch (error) {
    throw new Error('Failed to load vendor analytics.', { cause: error });
  }
}

export async function getAdminGovernanceOverview() {
  try {
    const allVendors = await db.select().from(vendors);
    const allDocs = await db
      .select()
      .from(vendorDocuments)
      .orderBy(desc(vendorDocuments.submittedAt));
    const allReviews = await db
      .select()
      .from(reviews)
      .orderBy(desc(reviews.updatedAt));
    const allComplaints = await db
      .select()
      .from(complaints)
      .orderBy(desc(complaints.createdAt));

    const allAuditLogs = await db
      .select()
      .from(reviewAuditHistory)
      .orderBy(desc(reviewAuditHistory.updatedAt));

    return {
      vendors: allVendors.map(
        ({ qrTokenSecret, aadhaarNumber, panNumber, ...vendor }) => vendor
      ),
      documents: allDocs,
      reviews: allReviews,
      complaints: allComplaints,

      reviewAuditHistory: allAuditLogs,
    };
  } catch (error) {
    throw new Error('Failed to load admin moderation overview.', {
      cause: error,
    });
  }
}

export interface WebsiteReviewRecord {
  id: number;
  reviewCode: string;
  customerId: string | null;
  userName: string;
  userRoleLabel: string;
  avatarSeed: string;
  rating: number;
  reviewText: string;
  createdAt: string;
}

export async function getWebsiteReviews(): Promise<WebsiteReviewRecord[]> {
  const pool = createPool();
  const result = await pool.query(
    `SELECT id,
            review_code AS "reviewCode",
            customer_id AS "customerId",
            user_name AS "userName",
            user_role_label AS "userRoleLabel",
            avatar_seed AS "avatarSeed",
            rating::float AS "rating",
            review_text AS "reviewText",
            created_at AS "createdAt"
     FROM website_reviews
     ORDER BY id DESC;`
  );
  return result.rows;
}

export async function submitWebsiteReview(params: {
  customerId?: string | null;
  userName: string;
  userRoleLabel?: string;
  rating: number;
  reviewText: string;
}): Promise<WebsiteReviewRecord> {
  const pool = createPool();
  const cleanName = params.userName.trim() || 'Verified Customer';
  const cleanRole = (params.userRoleLabel || 'Verified Customer').trim();
  const initials =
    cleanName
      .split(/\s+/)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('')
      .slice(0, 2) || 'SN';
  const clampedRating = Math.min(5, Math.max(1, Number(params.rating) || 5));
  const reviewCode = `WREV-${crypto
    .randomBytes(3)
    .toString('hex')
    .toUpperCase()}`;

  const result = await pool.query(
    `INSERT INTO website_reviews (review_code, customer_id, user_name, user_role_label, avatar_seed, rating, review_text)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id,
               review_code AS "reviewCode",
               customer_id AS "customerId",
               user_name AS "userName",
               user_role_label AS "userRoleLabel",
               avatar_seed AS "avatarSeed",
               rating::float AS "rating",
               review_text AS "reviewText",
               created_at AS "createdAt";`,
    [
      reviewCode,
      params.customerId || null,
      cleanName,
      cleanRole,
      initials,
      clampedRating,
      params.reviewText.trim(),
    ]
  );

  return result.rows[0];
}
