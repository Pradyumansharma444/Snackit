import { z } from 'zod';

const text = (max: number, min = 1) => z.string().trim().min(min).max(max);
const integer = (min: number, max: number) =>
  z
    .union([z.number(), z.string().regex(/^\d+$/).transform(Number)])
    .pipe(z.int().min(min).max(max));
const mobile = z.string().regex(/^\+91[6-9]\d{9}$/);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const coordinates = {
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
};
const business = {
  businessName: text(130, 3),
  category: text(80),
  cuisine: text(120),
  description: text(400),
  address: text(350),
  locality: text(120),
  ...coordinates,
  openingTime: time,
  closingTime: time,
  isPureVeg: z.boolean(),
};
export const registration = z.discriminatedUnion('role', [
  z.strictObject({ role: z.literal('customer') }),
  z.strictObject({
    role: z.literal('vendor'),
    name: text(100, 2),
    age: integer(18, 110),
    phone: mobile.optional(),
    businessDetails: z.strictObject({
      ...business,
      stallType: text(60),
      fssaiNumber: z.string().regex(/^\d{14}$/),
      legalTermsAccepted: z.literal(true),
      kycVerificationMethod: z.literal('manual').optional(),
    }),
  }),
]);
const dietaryPreference = z.enum(['all', 'pure_veg', 'veg', 'non_veg']);
export const dietInput = z.strictObject({ dietaryPreference });
export const profileInput = z.strictObject({
  name: text(100, 2),
  age: integer(12, 110),
  preferredBudgetMax: integer(1, 100000).optional(),
  dietaryPreference: dietaryPreference.optional(),
});
export const vendorInput = z
  .strictObject({
    ...business,
    phone: z.string().regex(/^(?:\+91[ -]?)?[6-9]\d{9}$/),
    isOpenNow: z.boolean(),
    appealMessage: text(1500),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0);
const image = z
  .string()
  .max(2000)
  .regex(/^(?:[\w-]+|https:\/\/[^\s]+|\/food\/[\w.-]+)$/);
export const photoStyle=z.strictObject({
  caption:z.string().trim().max(120),shape:z.enum(['rounded','circle','wide','square']),
  motion:z.enum(['none','zoom','float']),focus:z.number().min(0).max(100),zoom:z.number().min(1).max(2),
  theme:z.enum(['plain','mango','mint','rose','night']).optional()
});
export const dishGallery=z.array(photoStyle.extend({id:z.uuid()})).max(6).refine(items=>new Set(items.map(i=>i.id)).size===items.length);
export const menuInput = z.strictObject({
  name: text(120),
  price: integer(1, 100000),
  category: text(100).optional(),
  description: text(1200).optional(),
  isVeg: z.boolean().optional(),
  isAvailable: z.boolean().optional(),
  offerText: text(200, 0).nullish(),
  imageUrl: image.optional(),gallery:dishGallery.optional(),
});
export const editMenuInput = menuInput
  .partial()
  .omit({ imageUrl: true })
  .refine((v) => Object.keys(v).length > 0);
export const documentInput = z
  .strictObject({
    documentType: z.enum([
      'fssai_registration',
      'street_vending_certificate',
      'municipal_trade_license',
      'identity_proof',
    ]),
    documentNumber: text(96),
    documentUrl: z
      .union([z.literal(''), z.url({ protocol: /^https$/ }).max(2048)])
      .optional(),
  })
  .refine(
    (d) =>
      d.documentType !== 'fssai_registration' ||
      /^\d{14}$/.test(d.documentNumber),
    { message: 'Enter a 14-digit FSSAI number.' }
  );
export const documentDecision = z.strictObject({
  status: z.enum(['verified', 'rejected']),
  adminRemarks: text(1500).optional(),
});
export const vendorDecision = z
  .strictObject({
    identityVerificationStatus: z
      .enum(['pending', 'verified', 'rejected'])
      .optional(),
    investigationStatus: z
      .enum(['clear', 'under_review', 'warning_issued', 'penalized'])
      .optional(),
    appealStatus: z
      .enum(['none', 'pending', 'approved', 'rejected'])
      .optional(),
    customerWarningBanner: text(500, 0).nullish(),
    rankingPenaltyPoints: z.number().min(0).max(100).optional(),
    rankingPenaltyReason: text(1000, 0).nullish(),
  })
  .refine((v) => Object.keys(v).length > 0);
export const reviewDecision = z.strictObject({
  moderationStatus: z.enum(['published', 'quarantined', 'rejected']),
  aiModerationNote: text(1500).optional(),
});
export const complaintDecision = z.strictObject({
  status: z.enum(['confirmed_violation', 'dismissed', 'resolved']),
  adminResolutionNote: text(1500).optional(),
  customerWarningBanner: text(500, 0).nullish(),
});
export const websiteInput = z.strictObject({
  rating: integer(1, 5),
  reviewText: text(1000, 5),
});

const vendorId = text(80);
const photoLink = z
  .union([z.literal(''), z.url({ protocol: /^https$/ }).max(2048)])
  .nullish();
export const engagement = z.strictObject({
  eventType: z.enum(['profile_view', 'search_hit', 'direction_request']),
  searchQuery: text(200, 0).optional(),
  menuItemId: integer(1, 2147483647).optional(),
});
export const visitInput = z
  .strictObject({
    vendorId,
    qrToken: text(256).optional(),
    manualCode: z
      .string()
      .regex(/^[0-9]{4}$/)
      .optional(),
    customerLat: coordinates.latitude,
    customerLng: coordinates.longitude,
  })
  .refine((v) => (v.manualCode === undefined) !== (v.qrToken === undefined));
export const reviewInput = z.strictObject({
  vendorId,
  tasteRating: integer(1, 5),
  cleanlinessRating: integer(1, 5),
  serviceRating: integer(1, 5),
  valueRating: integer(1, 5),
  reviewText: text(2000, 5),
  photoUrl: photoLink,
});
export const complaintInput = z.strictObject({
  vendorId,
  category: z.enum([
    'hygiene',
    'pricing',
    'food quality',
    'behaviour',
    'other',
    'hygiene_issue',
    'overcharging',
    'stale_food',
    'misleading_menu',
    'service_conduct',
  ]),
  title: text(100),
  description: text(2000, 10),
  evidencePhotoUrl: photoLink,
});
export const vendorReply = z.strictObject({ replyText: text(2000) });
export const vendorResponse = z.strictObject({ responseText: text(2000) });
