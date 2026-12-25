import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// 1. Users table — Linked to Firebase Auth UID or verified mobile number, enforces one identity per account
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  phone: text('phone'),
  age: integer('age'),
  role: text('role').notNull().default('customer'), // 'customer' | 'vendor' | 'admin'
  onboardingCompleted: boolean('onboarding_completed').notNull().default(false),
  accountStatus: text('account_status').notNull().default('active'), // 'active' | 'flagged' | 'suspended'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 2. Customer Profiles — Strict 1-to-1 permanent customer_id per customer user
export const customerProfiles = pgTable('customer_profiles', {
  id: serial('id').primaryKey(),
  customerId: text('customer_id').notNull().unique(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  preferredBudgetMax: integer('preferred_budget_max').default(150),
  dietaryPreference: text('dietary_preference').default('all'), // 'all' | 'veg' | 'non_veg' | 'pure_veg'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 3. Vendors — Strict 1-to-1 permanent vendor_id per business owner user
export const vendors = pgTable('vendors', {
  id: serial('id').primaryKey(),
  vendorId: text('vendor_id').notNull().unique(),
  ownerUserId: integer('owner_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  businessName: text('business_name').notNull(),
  stallType: text('stall_type').notNull().default('Street Food Counter'),
  category: text('category').notNull(),
  cuisine: text('cuisine').notNull(),
  description: text('description').notNull(),
  address: text('address').notNull(),
  locality: text('locality').notNull(),
  latitude: doublePrecision('latitude').notNull(),
  longitude: doublePrecision('longitude').notNull(),
  phone: text('phone').notNull(),
  openingTime: text('opening_time').notNull().default('08:30'),
  closingTime: text('closing_time').notNull().default('22:30'),
  isOpenNow: boolean('is_open_now').notNull().default(true),
  isPureVeg: boolean('is_pure_veg').notNull().default(true),
  coverImageUrl: text('cover_image_url').notNull(),
  qrTokenSecret: text('qr_token_secret').notNull().unique(),
  geofenceRadiusMeters: integer('geofence_radius_meters').notNull().default(150),
  checkInCooldownMinutes: integer('check_in_cooldown_minutes').notNull().default(120),
  fssaiNumber: text('fssai_number'),
  aadhaarNumber: text('aadhaar_number'),
  panNumber: text('pan_number'),
  kycVerificationMethod: text('kyc_verification_method').notNull().default('digilocker'), // 'digilocker' | 'manual'
  legalTermsAccepted: boolean('legal_terms_accepted').notNull().default(false),
  identityVerificationStatus: text('identity_verification_status').notNull().default('pending'), // 'pending' | 'verified' | 'rejected'
  documentVerificationStatus: text('document_verification_status').notNull().default('pending'), // 'pending' | 'verified' | 'rejected' | 'not_submitted'
  investigationStatus: text('investigation_status').notNull().default('clear'), // 'clear' | 'under_review' | 'warning_issued' | 'penalized'
  customerWarningBanner: text('customer_warning_banner'),
  reputationScore: doublePrecision('reputation_score').notNull().default(5.0),
  rankingPenaltyPoints: doublePrecision('ranking_penalty_points').notNull().default(0),
  rankingPenaltyReason: text('ranking_penalty_reason'),
  appealStatus: text('appeal_status').notNull().default('none'), // 'none' | 'pending' | 'approved' | 'rejected'
  appealMessage: text('appeal_message'),
  menuLastUpdatedAt: timestamp('menu_last_updated_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 4. Menu Items — Linked to vendor_id with real-time availability and prices
export const menuItems = pgTable('menu_items', {
  id: serial('id').primaryKey(),
  vendorId: text('vendor_id')
    .references(() => vendors.vendorId, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  category: text('category').notNull(),
  description: text('description').notNull(),
  price: integer('price').notNull(),
  isVeg: boolean('is_veg').notNull().default(true),
  isAvailable: boolean('is_available').notNull().default(true),
  offerText: text('offer_text'),
  imageUrl: text('image_url').notNull(),
  searchSelectCount: integer('search_select_count').notNull().default(0),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 5. Verified Visits — QR + GPS validated check-ins (minimum location data stored)
export const verifiedVisits = pgTable('verified_visits', {
  id: serial('id').primaryKey(),
  visitCode: text('visit_code').notNull().unique(),
  customerId: text('customer_id')
    .references(() => customerProfiles.customerId, { onDelete: 'cascade' })
    .notNull(),
  vendorId: text('vendor_id')
    .references(() => vendors.vendorId, { onDelete: 'cascade' })
    .notNull(),
  qrTokenUsed: text('qr_token_used').notNull(),
  distanceMetersAtScan: doublePrecision('distance_meters_at_scan').notNull(),
  isGeofenceVerified: boolean('is_geofence_verified').notNull().default(true),
  verificationMethod: text('verification_method').notNull().default('qr_plus_gps'),
  visitedAt: timestamp('visited_at').defaultNow().notNull(),
});

// 6. Verified Customer Reviews — Strictly ONE active review per (customer_id, vendor_id)
export const reviews = pgTable(
  'reviews',
  {
    id: serial('id').primaryKey(),
    reviewCode: text('review_code').notNull().unique(),
    customerId: text('customer_id')
      .references(() => customerProfiles.customerId, { onDelete: 'cascade' })
      .notNull(),
    vendorId: text('vendor_id')
      .references(() => vendors.vendorId, { onDelete: 'cascade' })
      .notNull(),
    verifiedVisitId: integer('verified_visit_id')
      .references(() => verifiedVisits.id, { onDelete: 'restrict' })
      .notNull(),
    tasteRating: integer('taste_rating').notNull(),
    cleanlinessRating: integer('cleanliness_rating').notNull(),
    serviceRating: integer('service_rating').notNull(),
    valueRating: integer('value_rating').notNull(),
    overallRating: doublePrecision('overall_rating').notNull(),
    reviewText: text('review_text').notNull(),
    photoUrl: text('photo_url'),
    vendorReply: text('vendor_reply'),
    vendorRepliedAt: timestamp('vendor_replied_at'),
    moderationStatus: text('moderation_status').notNull().default('published'), // 'published' | 'quarantined' | 'rejected'
    aiAuthenticityScore: integer('ai_authenticity_score').notNull().default(95),
    aiFlags: text('ai_flags').default('[]'),
    aiModerationNote: text('ai_moderation_note'),
    revisionCount: integer('revision_count').notNull().default(1),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    uniqueCustomerVendorIdx: uniqueIndex('unique_customer_vendor_review_idx').on(
      table.customerId,
      table.vendorId
    ),
  })
);

// 7. Review Audit History — Preserves historical updates when a customer updates their single active review
export const reviewAuditHistory = pgTable('review_audit_history', {
  id: serial('id').primaryKey(),
  reviewId: integer('review_id')
    .references(() => reviews.id, { onDelete: 'cascade' })
    .notNull(),
  customerId: text('customer_id').notNull(),
  vendorId: text('vendor_id').notNull(),
  previousOverallRating: doublePrecision('previous_overall_rating').notNull(),
  previousReviewText: text('previous_review_text').notNull(),
  newOverallRating: doublePrecision('new_overall_rating').notNull(),
  newReviewText: text('new_review_text').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 8. Complaints — Customer complaint records with AI intelligence analysis & admin moderation
export const complaints = pgTable('complaints', {
  id: serial('id').primaryKey(),
  complaintCode: text('complaint_code').notNull().unique(),
  customerId: text('customer_id')
    .references(() => customerProfiles.customerId, { onDelete: 'cascade' })
    .notNull(),
  vendorId: text('vendor_id')
    .references(() => vendors.vendorId, { onDelete: 'cascade' })
    .notNull(),
  verifiedVisitId: integer('verified_visit_id').references(() => verifiedVisits.id, {
    onDelete: 'set null',
  }),
  category: text('category').notNull(), // 'hygiene_issue' | 'overcharging' | 'stale_food' | 'misleading_menu' | 'service_conduct'
  title: text('title').notNull(),
  description: text('description').notNull(),
  evidencePhotoUrl: text('evidence_photo_url'),
  aiSeverity: text('ai_severity').notNull().default('medium'), // 'low' | 'medium' | 'high' | 'critical'
  aiCredibilityScore: integer('ai_credibility_score').notNull().default(80),
  aiPatternAnalysis: text('ai_pattern_analysis').notNull(),
  aiRecommendation: text('ai_recommendation').notNull(),
  status: text('status').notNull().default('under_investigation'), // 'submitted' | 'under_investigation' | 'vendor_responded' | 'confirmed_violation' | 'dismissed' | 'resolved'
  vendorResponse: text('vendor_response'),
  vendorRespondedAt: timestamp('vendor_responded_at'),
  adminResolutionNote: text('admin_resolution_note'),
  resolvedAt: timestamp('resolved_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 9. Vendor Official Documents — Separate from customer-observed cleanliness ratings
export const vendorDocuments = pgTable('vendor_documents', {
  id: serial('id').primaryKey(),
  vendorId: text('vendor_id')
    .references(() => vendors.vendorId, { onDelete: 'cascade' })
    .notNull(),
  documentType: text('document_type').notNull(), // 'fssai_registration' | 'street_vending_certificate' | 'municipal_trade_license' | 'identity_proof'
  documentNumber: text('document_number').notNull(),
  documentUrl: text('document_url').notNull(),
  status: text('status').notNull().default('pending'), // 'pending' | 'verified' | 'rejected'
  adminRemarks: text('admin_remarks'),
  submittedAt: timestamp('submitted_at').defaultNow().notNull(),
  reviewedAt: timestamp('reviewed_at'),
});

// 10. Saved Favourites — Customer bookmarked vendors
export const savedFavourites = pgTable(
  'saved_favourites',
  {
    id: serial('id').primaryKey(),
    customerId: text('customer_id')
      .references(() => customerProfiles.customerId, { onDelete: 'cascade' })
      .notNull(),
    vendorId: text('vendor_id')
      .references(() => vendors.vendorId, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    uniqueFavIdx: uniqueIndex('unique_customer_vendor_fav_idx').on(
      table.customerId,
      table.vendorId
    ),
  })
);

// 11. Vendor Engagement Events — Tracks profile views, search impressions, and direction clicks (strictly separate from verified footfall)
export const vendorEngagementEvents = pgTable('vendor_engagement_events', {
  id: serial('id').primaryKey(),
  vendorId: text('vendor_id')
    .references(() => vendors.vendorId, { onDelete: 'cascade' })
    .notNull(),
  customerId: text('customer_id'),
  eventType: text('event_type').notNull(), // 'profile_view' | 'search_hit' | 'direction_request'
  searchQuery: text('search_query'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Relations
export const usersRelations = relations(users, ({ one }) => ({
  customerProfile: one(customerProfiles, {
    fields: [users.id],
    references: [customerProfiles.userId],
  }),
  vendorProfile: one(vendors, {
    fields: [users.id],
    references: [vendors.ownerUserId],
  }),
}));

export const vendorsRelations = relations(vendors, ({ one, many }) => ({
  owner: one(users, {
    fields: [vendors.ownerUserId],
    references: [users.id],
  }),
  menuItems: many(menuItems),
  verifiedVisits: many(verifiedVisits),
  reviews: many(reviews),
  complaints: many(complaints),
  documents: many(vendorDocuments),
}));

// 12. Website Reviews — Customer testimonials about the Snackit website/app
export const websiteReviews = pgTable('website_reviews', {
  id: serial('id').primaryKey(),
  reviewCode: text('review_code').notNull().unique(),
  customerId: text('customer_id'),
  userName: text('user_name').notNull(),
  userRoleLabel: text('user_role_label').notNull().default('Verified Customer'),
  avatarSeed: text('avatar_seed').notNull().default('SN'),
  rating: doublePrecision('rating').notNull().default(5.0),
  reviewText: text('review_text').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

