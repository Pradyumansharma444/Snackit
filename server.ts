import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { installMedia, mediaFor,canAttach,attachGallery } from './src/middleware/media.ts';
import { mediaUrl } from './src/media.ts';
import { checkFirebaseCredentials } from './src/lib/firebase-admin.ts';
import path from 'node:path';
import 'dotenv/config';
import QRCode from 'qrcode';
import { eq, and, desc, sql, inArray } from 'drizzle-orm';
import {
  db,
  connectDatabase,
  checkAccountStorage,
  closeDatabase,
} from './src/db/index.ts';
import { pathToFileURL } from 'node:url';
import {
  apiErrors,
  apiFailure,
  configureHttp,
  validate,
} from './src/middleware/http.ts';
import * as input from './src/middleware/inputs.ts';
import {
  users,
  customerProfiles,
  vendors,
  menuItems,
  reviews,
  complaints,
  vendorDocuments,
  savedFavourites,
  verifiedVisits,
} from './src/db/schema.ts';
import {
  getIdentityForUser,
  registerOrLoginAccount,
  completeCustomerProfileOnboarding,
  getAllVendorsWithDetails,
  recordVendorEngagement,
  verifyAndRecordQrVisit,
  stallCode,
  submitOrUpdateVerifiedReview,
  submitCustomerComplaint,
  getVendorDashboardAnalytics,
  getAdminGovernanceOverview,
  recalculateAndPersistVendorReputation,
  getWebsiteReviews,
  submitWebsiteReview,
} from './src/db/repository.ts';
import {
  requireAuth,
  requireRole,
  requireCustomer,
  AuthRequest,
  verifyFirebase,
  optionalAuth,
} from './src/middleware/auth.ts';

export function createApi() {
  const app = express();
  configureHttp(app);
  app.get('/api/config', (_req, res) => {
    const publicKey = process.env.VITE_GOOGLE_MAPS_API_KEY?.trim();
    res.json({
      googleMapsApiKey:
        publicKey && !/^(YOUR_|REPLACE_|<)/i.test(publicKey) ? publicKey : '',
      platformName: 'Snackit',
    });
  });
  // Run independent checks concurrently, including on the first sign-in.
  app.get('/api/auth/ready', async (_req, res) => {
    try {
      await Promise.all([checkAccountStorage(), checkFirebaseCredentials()]);
      res.json({ ready: true });
    } catch {
      res.status(503).json({
        code: 'SERVICE_UNAVAILABLE',
        error: 'Sign-in is temporarily unavailable.',
      });
    }
  });
  app.use('/api', async (_req, res, next) => {
    try {
      await connectDatabase();
    } catch {
      res.status(503).json({
        code: 'SERVICE_UNAVAILABLE',
        error: 'Account and menu services are temporarily unavailable.',
      });
      return;
    }
    next();
  });

  // Retrieve current user identity
  app.get('/api/auth/session', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.authUser) {
        return res.status(401).json({ error: 'Not authenticated' });
      }
      const identity = await getIdentityForUser(req.authUser.id);
      res.json(identity);
    } catch (error) {
      apiFailure(req, res, error);
    }
  });

  // Register or log in without ever generating duplicate customer_id or vendor_id
  app.post(
    '/api/auth/register',
    verifyFirebase,
    validate(input.registration),
    async (req: AuthRequest, res) => {
      try {
        const account = req.firebaseUser!;
        const uid = account.uid;
        const { role, businessDetails: details } = req.body;
        const vendor = role === 'vendor';
        const [existing] = await db
          .select()
          .from(users)
          .where(eq(users.uid, uid))
          .limit(1);
        if (existing?.accountStatus === 'suspended')
          return res
            .status(403)
            .json({ code: 'ACCOUNT_DISABLED', error: 'Account suspended.' });
        if (existing && (!vendor || existing.role !== 'customer'))
          return res.json(await getIdentityForUser(existing.id));
        const email =
          account.email_verified && account.email
            ? account.email.toLowerCase()
            : uid + '@auth.local';
        if (!existing) {
          const [duplicate] = await db
            .select({ id: users.id })
            .from(users)
            .where(eq(users.email, email))
            .limit(1);
          if (duplicate)
            return res.status(409).json({
              error:
                'This email is already registered. Use your original sign-in method or contact support.',
            });
        }
        if (vendor && !account.phone_number && !req.body.phone) {
          return res
            .status(400)
            .json({ error: 'Enter a stall contact number.' });
        }
        const result = await registerOrLoginAccount({
          uid,
          email,
          name: vendor ? req.body.name : account.name || 'Snackit User',
          phone: account.phone_number || (vendor ? req.body.phone : undefined),
          age: vendor ? Number(req.body.age) : undefined,
          role: vendor ? 'vendor' : 'customer',
          onboardingCompleted: vendor,
          businessDetails: vendor ? details : undefined,
        });
        res.json(result);
      } catch (error) {
        apiFailure(req, res, error);
      }
    }
  );

  // Complete Customer Onboarding (Name + Age + Explore Snackit)
  app.post(
    '/api/auth/customer-onboarding',
    requireAuth,
    requireRole(['customer']),
    validate(input.profileInput),
    async (req: AuthRequest, res) => {
      try {
        if (!req.authUser) {
          return res.status(401).json({ error: 'Not authenticated' });
        }
        const { name, age, preferredBudgetMax, dietaryPreference } = req.body;
        const updatedIdentity = await completeCustomerProfileOnboarding({
          userId: req.authUser.id,
          name: String(name).trim(),
          age,
          preferredBudgetMax: preferredBudgetMax
            ? Number(preferredBudgetMax)
            : undefined,
          dietaryPreference,
        });
        res.json(updatedIdentity);
      } catch (error) {
        apiFailure(req, res, error);
      }
    }
  );

  app.post(
    '/api/customer/diet',
    requireAuth,
    requireCustomer,
    validate(input.dietInput),
    async (req: AuthRequest, res) => {
      try {
        const [saved] = await db
          .update(customerProfiles)
          .set({ dietaryPreference: req.body.dietaryPreference })
          .where(eq(customerProfiles.userId, req.authUser!.id))
          .returning({ dietaryPreference: customerProfiles.dietaryPreference });
        if (!saved)
          return res.status(404).json({ error: 'Profile not found.' });
        res.json(saved);
      } catch (e) {
        apiFailure(req, res, e);
      }
    }
  );
  installMedia(app);
  // Get all vendors for Customer Discovery
  app.get('/api/vendors', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const customerId = req.authUser
        ? (await getIdentityForUser(req.authUser.id))?.customerId
        : null;
      const list = await getAllVendorsWithDetails(customerId);
      res.json({
        vendors: list.map((v) => {
          const media = mediaFor(v.vendorId).filter((i) => i.visible);
          return {
            ...v,
            media,
            menuItems: v.menuItems.map((dish) => {
              const photo = media.find(
                (i) => i.placement === 'dish' && i.dishId === dish.id
              );
              return photo
                ? { ...dish, imageUrl: mediaUrl(v.vendorId, photo.id) }
                : dish;
            }),
          };
        }),
      });
    } catch (error) {
      apiFailure(req, res, error);
    }
  });

  // Record non-footfall engagement events (profile views, search hits, direction clicks)
  app.post(
    '/api/vendors/:vendorId/engagement',
    optionalAuth,
    validate(input.engagement),
    async (req: AuthRequest, res) => {
      try {
        const { vendorId } = req.params;
        const customerId = req.authUser
          ? (await getIdentityForUser(req.authUser.id))?.customerId
          : null;
        const { eventType, searchQuery } = req.body;
        if (
          !['profile_view', 'search_hit', 'direction_request'].includes(
            eventType
          )
        ) {
          return res.status(400).json({ error: 'Invalid eventType' });
        }
        await recordVendorEngagement({
          vendorId,
          customerId,
          eventType,
          searchQuery,
        });
        if (eventType === 'search_hit' && req.body.menuItemId) {
          await db
            .update(menuItems)
            .set({ searchSelectCount: sql`${menuItems.searchSelectCount} + 1` })
            .where(
              and(
                eq(menuItems.vendorId, vendorId),
                eq(menuItems.id, req.body.menuItemId)
              )
            );
        }
        res.json({ ok: true });
      } catch (error) {
        apiFailure(req, res, error);
      }
    }
  );

  // Toggle favourite vendor for a customer
  app.post(
    '/api/vendors/:vendorId/favourite',
    requireAuth,
    requireCustomer,
    async (req: AuthRequest, res) => {
      try {
        const identity = await getIdentityForUser(req.authUser!.id);
        if (!identity?.customerId) {
          return res.status(403).json({
            error:
              'Only registered customer accounts can save favourite vendors.',
          });
        }
        const { vendorId } = req.params;
        const existing = await db
          .select()
          .from(savedFavourites)
          .where(
            and(
              eq(savedFavourites.customerId, identity.customerId),
              eq(savedFavourites.vendorId, vendorId)
            )
          )
          .limit(1);

        if (existing.length > 0) {
          await db
            .delete(savedFavourites)
            .where(eq(savedFavourites.id, existing[0].id));
          return res.json({ isFavourite: false });
        } else {
          await db.insert(savedFavourites).values({
            customerId: identity.customerId,
            vendorId,
          });
          return res.json({ isFavourite: true });
        }
      } catch (error) {
        apiFailure(req, res, error);
      }
    }
  );

  // Customer activity & permanent profile details
  app.get(
    '/api/customer/activity',
    requireAuth,
    requireCustomer,
    async (req: AuthRequest, res) => {
      try {
        const identity = await getIdentityForUser(req.authUser!.id);
        if (!identity?.customerId) {
          return res.status(403).json({ error: 'Customer profile not found.' });
        }
        const cId = identity.customerId;
        const visits = await db
          .select()
          .from(verifiedVisits)
          .where(eq(verifiedVisits.customerId, cId))
          .orderBy(desc(verifiedVisits.visitedAt));
        const myReviews = await db
          .select()
          .from(reviews)
          .where(eq(reviews.customerId, cId))
          .orderBy(desc(reviews.updatedAt));
        const myComplaints = await db
          .select()
          .from(complaints)
          .where(eq(complaints.customerId, cId))
          .orderBy(desc(complaints.createdAt));
        const myFavs = await db
          .select()
          .from(savedFavourites)
          .where(eq(savedFavourites.customerId, cId));
        const allVendors = await db
          .select({
            vendorId: vendors.vendorId,
            businessName: vendors.businessName,
          })
          .from(vendors);
        const vendorMap: Record<string, string> = {};
        for (const v of allVendors) {
          vendorMap[v.vendorId] = v.businessName;
        }

        res.json({
          customerId: cId,
          user: identity.user,
          profile: identity.customerProfile,
          visits: visits.map(({ qrTokenUsed, ...v }) => ({
            ...v,
            vendorName: vendorMap[v.vendorId] ?? v.vendorId,
          })),
          reviews: myReviews.map((r) => ({
            id: r.id,
            vendorId: r.vendorId,
            reviewCode: r.reviewCode,
            reviewText: r.reviewText,
            overallRating: r.overallRating,
            createdAt: r.createdAt,
            vendorReply: r.vendorReply,
            vendorName: vendorMap[r.vendorId] ?? r.vendorId,
          })),
          complaints: myComplaints.map((c) => ({
            id: c.id,
            vendorId: c.vendorId,
            complaintCode: c.complaintCode,
            status: c.status,
            title: c.title,
            createdAt: c.createdAt,
            vendorResponse: c.vendorResponse,
            adminResolutionNote: c.adminResolutionNote,
            vendorName: vendorMap[c.vendorId] ?? c.vendorId,
          })),
          favourites: myFavs.map((f) => ({
            ...f,
            vendorName: vendorMap[f.vendorId] ?? f.vendorId,
          })),
        });
      } catch (error) {
        apiFailure(req, res, error);
      }
    }
  );

  // Verify QR Scan & Geofence Check-in
  app.post(
    '/api/visits/verify-qr',
    requireAuth,
    requireCustomer,
    validate(input.visitInput),
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 5,
      skipSuccessfulRequests: true,
      skip: (req) => req.body.manualCode === undefined,
      keyGenerator: (req: AuthRequest) => String(req.authUser!.id),
      message: {
        error:
          'Too many failed codes. Scan the stall QR or retry in 15 minutes.',
      },
    }),
    async (req: AuthRequest, res) => {
      try {
        const identity = await getIdentityForUser(req.authUser!.id);
        if (!identity?.customerId) {
          return res.status(403).json({
            error:
              'Only registered Customer accounts with a permanent customer_id can check in via QR.',
          });
        }
        const { vendorId, qrToken, manualCode, customerLat, customerLng } =
          req.body;
        const result = await verifyAndRecordQrVisit({
          customerId: identity.customerId,
          vendorId,
          qrToken,
          manualCode,
          customerLat,
          customerLng,
        });

        if (!result.success) {
          return res.status(400).json(result);
        }

        res.json(result);
      } catch (error) {
        apiFailure(req, res, error);
      }
    }
  );

  // Submit or update single active Verified Review per (customer_id, vendor_id)
  app.post(
    '/api/reviews',
    requireAuth,
    requireCustomer,
    validate(input.reviewInput),
    async (req: AuthRequest, res) => {
      try {
        const identity = await getIdentityForUser(req.authUser!.id);
        if (!identity?.customerId) {
          return res.status(403).json({
            error:
              'Only registered Customer accounts can submit verified reviews.',
          });
        }
        const {
          vendorId,
          tasteRating,
          cleanlinessRating,
          serviceRating,
          valueRating,
          reviewText,
          photoUrl,
        } = req.body;

        if (!vendorId || !reviewText || String(reviewText).trim().length < 5) {
          return res.status(400).json({
            error: 'Please provide written feedback of at least 5 characters.',
          });
        }

        const ratings = [
          Number(tasteRating),
          Number(cleanlinessRating),
          Number(serviceRating),
          Number(valueRating),
        ];
        if (ratings.some((r) => !Number.isInteger(r) || r < 1 || r > 5)) {
          return res.status(400).json({
            error: 'All category ratings must be integers between 1 and 5.',
          });
        }

        const result = await submitOrUpdateVerifiedReview({
          customerId: identity.customerId,
          vendorId,
          tasteRating: Number(tasteRating),
          cleanlinessRating: Number(cleanlinessRating),
          serviceRating: Number(serviceRating),
          valueRating: Number(valueRating),
          reviewText: String(reviewText),
          photoUrl: photoUrl || null,
        });

        if (!result.success) {
          return res.status(400).json(result);
        }

        res.json({
          success: true,
          wasUpdated: result.wasUpdated,
          review: { reviewCode: result.review?.reviewCode },
        });
      } catch (error) {
        apiFailure(req, res, error);
      }
    }
  );

  // Submit Customer Complaint with AI Intelligence analysis
  app.post(
    '/api/complaints',
    requireAuth,
    requireCustomer,
    validate(input.complaintInput),
    async (req: AuthRequest, res) => {
      try {
        const identity = await getIdentityForUser(req.authUser!.id);
        if (!identity?.customerId) {
          return res.status(403).json({
            error: 'Only registered Customer accounts can submit complaints.',
          });
        }
        const { vendorId, category, title, description, evidencePhotoUrl } =
          req.body;
        if (
          !vendorId ||
          !category ||
          !title ||
          !description ||
          String(description).trim().length < 10
        ) {
          return res.status(400).json({
            error:
              'Vendor, category, title, and a detailed description (min 10 chars) are required.',
          });
        }

        const result = await submitCustomerComplaint({
          customerId: identity.customerId,
          vendorId,
          category,
          title: String(title),
          description: String(description),
          evidencePhotoUrl: evidencePhotoUrl || null,
        });

        res.json({
          success: true,
          complaint: { complaintCode: result.complaint.complaintCode },
        });
      } catch (error) {
        apiFailure(req, res, error);
      }
    }
  );

  // Get all Customer Website Reviews stored in PostgreSQL
  app.get('/api/website-reviews', async (req, res) => {
    try {
      const websiteReviews = await getWebsiteReviews();
      res.json({
        reviews: websiteReviews.map(
          ({ id, userName, rating, reviewText, createdAt }) => ({
            id,
            userName,
            rating,
            reviewText,
            createdAt,
          })
        ),
      });
    } catch (error) {
      apiFailure(req, res, error);
    }
  });

  // Submit a Customer Review about the Snackit Website/App (persisted in PostgreSQL)
  app.post(
    '/api/website-reviews',
    requireAuth,
    requireCustomer,
    validate(input.websiteInput),
    async (req: AuthRequest, res) => {
      try {
        const identity = await getIdentityForUser(req.authUser!.id);
        const { rating, reviewText } = req.body;
        if (!reviewText || String(reviewText).trim().length < 5) {
          return res.status(400).json({
            error:
              'Please write at least 5 characters for your website review.',
          });
        }
        const created = await submitWebsiteReview({
          customerId: identity?.customerId,
          userName: req.authUser!.name,
          userRoleLabel: 'Snackit user',
          rating: Number(rating) || 5,
          reviewText: String(reviewText),
        });

        res.json({
          success: true,
          review: created,
        });
      } catch (error) {
        apiFailure(req, res, error);
      }
    }
  );

  // Vendor Dashboard Data & Real Analytics (Protected by RBAC)
  app.get(
    '/api/vendor/dashboard',
    requireAuth,
    requireRole(['vendor']),
    async (req: AuthRequest, res) => {
      try {
        const identity = await getIdentityForUser(req.authUser!.id);
        const targetVendorId = identity?.vendorId;
        if (!targetVendorId) {
          return res
            .status(404)
            .json({ error: 'No vendor profile associated with this account.' });
        }

        const dashboard = await getVendorDashboardAnalytics(targetVendorId);
        const qrPayload = JSON.stringify({
          platform: 'Snackit',
          vendorId: dashboard.vendor.vendorId,
          token: dashboard.vendor.qrTokenSecret,
        });
        const qrDataUrl = await QRCode.toDataURL(qrPayload, {
          width: 720,
          margin: 4,
          color: {
            dark: '#0F172A',
            light: '#FFFFFF',
          },
        });

        const { qrTokenSecret, aadhaarNumber, panNumber, ...vendor } =
          dashboard.vendor;
        res.json({
          ...dashboard,
          media: mediaFor(vendor.vendorId),
          vendor,
          user: { name: identity!.user.name, phone: identity!.user.phone },
          qrDataUrl,
          manualCode: stallCode(vendor.vendorId, qrTokenSecret),
        });
      } catch (error) {
        apiFailure(req, res, error);
      }
    }
  );

  // Update Vendor Store Profile, Timings, GPS, or Submit Appeal
  app.put(
    '/api/vendor/profile',
    requireAuth,
    requireRole(['vendor']),
    validate(input.vendorInput),
    async (req: AuthRequest, res) => {
      try {
        const identity = await getIdentityForUser(req.authUser!.id);
        if (!identity?.vendorId) {
          return res.status(403).json({ error: 'Vendor identity required.' });
        }
        const {
          businessName,
          category,
          cuisine,
          description,
          address,
          locality,
          latitude,
          longitude,
          phone,
          openingTime,
          closingTime,
          isOpenNow,
          isPureVeg,
          appealMessage,
        } = req.body;

        const updatePayload: Record<string, any> = {};
        if (businessName !== undefined)
          updatePayload.businessName = String(businessName).trim();
        if (category !== undefined)
          updatePayload.category = String(category).trim();
        if (cuisine !== undefined)
          updatePayload.cuisine = String(cuisine).trim();
        if (description !== undefined)
          updatePayload.description = String(description).trim();
        if (address !== undefined)
          updatePayload.address = String(address).trim();
        if (locality !== undefined)
          updatePayload.locality = String(locality).trim();
        if (typeof latitude === 'number') updatePayload.latitude = latitude;
        if (typeof longitude === 'number') updatePayload.longitude = longitude;
        if (phone !== undefined) updatePayload.phone = String(phone).trim();
        if (openingTime !== undefined) updatePayload.openingTime = openingTime;
        if (closingTime !== undefined) updatePayload.closingTime = closingTime;
        if (typeof isOpenNow === 'boolean') updatePayload.isOpenNow = isOpenNow;
        if (typeof isPureVeg === 'boolean') updatePayload.isPureVeg = isPureVeg;
        if (appealMessage !== undefined && String(appealMessage).trim()) {
          updatePayload.appealMessage = String(appealMessage).trim();
          updatePayload.appealStatus = 'pending';
        }

        const [updated] = await db
          .update(vendors)
          .set(updatePayload)
          .where(eq(vendors.vendorId, identity.vendorId))
          .returning();

        res.json({
          vendor: updated
            ? { vendorId: updated.vendorId, businessName: updated.businessName }
            : null,
        });
      } catch (error) {
        apiFailure(req, res, error);
      }
    }
  );

  // Add Menu Item (Vendor RBAC)
  app.post(
    '/api/vendor/menu',
    requireAuth,
    requireRole(['vendor']),
    validate(input.menuInput),
    async (req: AuthRequest, res) => {
      try {
        const identity = await getIdentityForUser(req.authUser!.id);
        if (!identity?.vendorId) {
          return res.status(403).json({ error: 'Vendor identity required.' });
        }
        const {
          name,
          category,
          description,
          price,
          isVeg,
          isAvailable,
          offerText,
          imageUrl,
        } = req.body;

        if (!name || price === undefined || Number(price) <= 0) {
          return res.status(400).json({
            error: 'Valid item name and positive price are required.',
          });
        }

        const gallery=req.body.gallery;
        if(gallery&&!canAttach(identity.vendorId,null,gallery))return res.status(400).json({error:'Choose private photos from your own stall.'});
        const [created] = await db
          .insert(menuItems)
          .values({
            vendorId: identity.vendorId,
            name: String(name).trim(),
            category: String(category || 'Street Specials').trim(),
            description: String(
              description || 'Freshly prepared at our stall.'
            ).trim(),
            price: Math.round(Number(price)),
            isVeg: isVeg !== false,
            isAvailable: isAvailable !== false,
            offerText: offerText ? String(offerText).trim() : null,
            imageUrl: imageUrl || 'vada_pav',
            updatedAt: new Date(),
          })
          .returning();

        await db
          .update(vendors)
          .set({ menuLastUpdatedAt: new Date() })
          .where(eq(vendors.vendorId, identity.vendorId));

        if(gallery)attachGallery(identity.vendorId,created.id,gallery);
        res.json({ menuItem: created });
      } catch (error) {
        apiFailure(req, res, error);
      }
    }
  );

  // Update Menu Item Price / Availability / Offer (Vendor RBAC)
  app.put(
    '/api/vendor/menu/:itemId',
    requireAuth,
    requireRole(['vendor']),
    validate(input.editMenuInput),
    async (req: AuthRequest, res) => {
      try {
        const identity = await getIdentityForUser(req.authUser!.id);
        if (!identity?.vendorId) {
          return res.status(403).json({ error: 'Vendor identity required.' });
        }
        const itemId = Number(req.params.itemId);
        if (!Number.isSafeInteger(itemId) || itemId < 1)
          return res.status(400).json({ error: 'Invalid dish.' });
        const {gallery,...changes}=req.body;
        if(gallery&&!canAttach(identity.vendorId,itemId,gallery))return res.status(400).json({error:'Photo unavailable. Select a private photo or one already on this dish.'});
        // editMenuInput is a strict allowlist. Update only the fields supplied.
        const [updated] = await db
          .update(menuItems)
          .set({ ...changes, updatedAt: new Date() })
          .where(
            and(
              eq(menuItems.id, itemId),
              eq(menuItems.vendorId, identity.vendorId)
            )
          )
          .returning();
        if (!updated)
          return res
            .status(404)
            .json({ error: 'Menu item not found for this vendor.' });
        await db
          .update(vendors)
          .set({ menuLastUpdatedAt: new Date() })
          .where(eq(vendors.vendorId, identity.vendorId));

        if(gallery)attachGallery(identity.vendorId,itemId,gallery);
        res.json({ menuItem: updated });
      } catch (error) {
        apiFailure(req, res, error);
      }
    }
  );

  // Delete Menu Item (Vendor RBAC)
  app.delete(
    '/api/vendor/menu/:itemId',
    requireAuth,
    requireRole(['vendor']),
    async (req: AuthRequest, res) => {
      try {
        const identity = await getIdentityForUser(req.authUser!.id);
        if (!identity?.vendorId) {
          return res.status(403).json({ error: 'Vendor identity required.' });
        }
        const itemId = Number(req.params.itemId);
        if (!Number.isSafeInteger(itemId) || itemId < 1)
          return res.status(400).json({ error: 'Invalid dish.' });
        const [removed] = await db
          .delete(menuItems)
          .where(
            and(
              eq(menuItems.id, itemId),
              eq(menuItems.vendorId, identity.vendorId)
            )
          )
          .returning({ id: menuItems.id });
        if(removed)attachGallery(identity.vendorId,itemId,[]);
        if (!removed)
          return res
            .status(404)
            .json({ error: 'Menu item not found for this vendor.' });
        await db
          .update(vendors)
          .set({ menuLastUpdatedAt: new Date() })
          .where(eq(vendors.vendorId, identity.vendorId));
        res.json({ ok: true });
      } catch (error) {
        apiFailure(req, res, error);
      }
    }
  );

  // Vendor Official Reply to Customer Review
  app.post(
    '/api/vendor/reviews/:reviewId/reply',
    requireAuth,
    requireRole(['vendor']),
    validate(input.vendorReply),
    async (req: AuthRequest, res) => {
      try {
        const identity = await getIdentityForUser(req.authUser!.id);
        if (!identity?.vendorId) {
          return res.status(403).json({ error: 'Vendor identity required.' });
        }
        const reviewId = Number(req.params.reviewId);
        const { replyText } = req.body;
        if (!replyText || !String(replyText).trim()) {
          return res.status(400).json({ error: 'Reply text cannot be empty.' });
        }

        const [updated] = await db
          .update(reviews)
          .set({
            vendorReply: String(replyText).trim(),
            vendorRepliedAt: new Date(),
          })
          .where(
            and(
              eq(reviews.id, reviewId),
              eq(reviews.vendorId, identity.vendorId)
            )
          )
          .returning();

        if (!updated)
          return res.status(404).json({ error: 'Review not found.' });
        res.json({
          review: { id: updated.id, vendorReply: updated.vendorReply },
        });
      } catch (error) {
        apiFailure(req, res, error);
      }
    }
  );

  // Vendor Official Response to Customer Complaint
  app.post(
    '/api/vendor/complaints/:complaintId/respond',
    requireAuth,
    requireRole(['vendor']),
    validate(input.vendorResponse),
    async (req: AuthRequest, res) => {
      try {
        const identity = await getIdentityForUser(req.authUser!.id);
        if (!identity?.vendorId) {
          return res.status(403).json({ error: 'Vendor identity required.' });
        }
        const complaintId = Number(req.params.complaintId);
        const { responseText } = req.body;
        if (!responseText || !String(responseText).trim()) {
          return res
            .status(400)
            .json({ error: 'Official response text is required.' });
        }

        const [updated] = await db
          .update(complaints)
          .set({
            vendorResponse: String(responseText).trim(),
            vendorRespondedAt: new Date(),
            status: 'vendor_responded',
          })
          .where(
            and(
              eq(complaints.id, complaintId),
              eq(complaints.vendorId, identity.vendorId),
              inArray(complaints.status, ['submitted', 'under_investigation'])
            )
          )
          .returning();

        if (!updated)
          return res.status(404).json({ error: 'Open report not found.' });
        res.json({
          complaint: {
            id: updated.id,
            vendorResponse: updated.vendorResponse,
            status: updated.status,
          },
        });
      } catch (error) {
        apiFailure(req, res, error);
      }
    }
  );

  // Vendor Submit Official Document / Certificate
  app.post(
    '/api/vendor/documents',
    requireAuth,
    requireRole(['vendor']),
    validate(input.documentInput),
    async (req: AuthRequest, res) => {
      try {
        const identity = await getIdentityForUser(req.authUser!.id);
        if (!identity?.vendorId) {
          return res.status(403).json({ error: 'Vendor identity required.' });
        }
        const { documentType, documentNumber, documentUrl } = req.body;
        if (!documentType || !documentNumber) {
          return res.status(400).json({
            error: 'Document type and registration number are required.',
          });
        }

        const id = identity.vendorId;
        const created = await db.transaction(async (tx) => {
          const [stall] = await tx
            .select()
            .from(vendors)
            .where(eq(vendors.vendorId, id))
            .for('update');
          const [record] = await tx
            .insert(vendorDocuments)
            .values({
              vendorId: id,
              documentType,
              documentNumber,
              documentUrl: documentUrl || '',
              status: 'pending',
            })
            .returning();
          if (
            documentType !== 'identity_proof' &&
            stall.documentVerificationStatus !== 'verified'
          ) {
            await tx
              .update(vendors)
              .set({ documentVerificationStatus: 'pending' })
              .where(eq(vendors.vendorId, id));
          }
          return record;
        });
        res.json({ document: created });
      } catch (error) {
        apiFailure(req, res, error);
      }
    }
  );

  // Admin Governance Overview (Admin RBAC)
  app.get(
    '/api/admin/overview',
    requireAuth,
    requireRole(['admin']),
    async (req, res) => {
      try {
        const overview = await getAdminGovernanceOverview();
        res.json(overview);
      } catch (error) {
        apiFailure(req, res, error);
      }
    }
  );

  // Admin: Verify Vendor Identity / Documents / Appeal Resolution
  app.post(
    '/api/admin/vendors/:vendorId/verify',
    requireAuth,
    requireRole(['admin']),
    validate(input.vendorDecision),
    async (req, res) => {
      try {
        const { vendorId } = req.params;
        const {
          identityVerificationStatus,
          investigationStatus,
          customerWarningBanner,
          rankingPenaltyPoints,
          rankingPenaltyReason,
          appealStatus,
        } = req.body;

        const updateFields: Record<string, any> = {};
        if (identityVerificationStatus)
          updateFields.identityVerificationStatus = identityVerificationStatus;
        if (investigationStatus)
          updateFields.investigationStatus = investigationStatus;
        if (customerWarningBanner !== undefined)
          updateFields.customerWarningBanner = customerWarningBanner || null;
        if (typeof rankingPenaltyPoints === 'number')
          updateFields.rankingPenaltyPoints = rankingPenaltyPoints;
        if (rankingPenaltyReason !== undefined)
          updateFields.rankingPenaltyReason = rankingPenaltyReason || null;
        if (appealStatus) {
          updateFields.appealStatus = appealStatus;
          if (appealStatus === 'approved') {
            updateFields.rankingPenaltyPoints = 0;
            updateFields.rankingPenaltyReason = null;
            updateFields.investigationStatus = 'clear';
            updateFields.customerWarningBanner = null;
          }
        }

        await db
          .update(vendors)
          .set(updateFields)
          .where(eq(vendors.vendorId, vendorId));

        await recalculateAndPersistVendorReputation(vendorId);
        const [updated] = await db
          .select()
          .from(vendors)
          .where(eq(vendors.vendorId, vendorId))
          .limit(1);

        res.json({
          vendor: updated
            ? { vendorId: updated.vendorId, businessName: updated.businessName }
            : null,
        });
      } catch (error) {
        apiFailure(req, res, error);
      }
    }
  );

  // Admin: Review Vendor Document Certificate
  app.post(
    '/api/admin/documents/:docId/review',
    requireAuth,
    requireRole(['admin']),
    validate(input.documentDecision),
    async (req, res) => {
      try {
        const docId = Number(req.params.docId);
        const { status, adminRemarks } = req.body;
        if (!Number.isSafeInteger(docId) || docId < 1)
          return res.status(400).json({ error: 'Invalid document.' });
        const updatedDoc = await db.transaction(async (tx) => {
          const [doc] = await tx
            .select()
            .from(vendorDocuments)
            .where(eq(vendorDocuments.id, docId));
          if (!doc) return null;
          await tx
            .select({ id: vendors.vendorId })
            .from(vendors)
            .where(eq(vendors.vendorId, doc.vendorId))
            .for('update');
          const [updated] = await tx
            .update(vendorDocuments)
            .set({
              status,
              adminRemarks: adminRemarks || null,
              reviewedAt: new Date(),
            })
            .where(eq(vendorDocuments.id, docId))
            .returning();
          // Identity is reviewed separately and cannot count as a business certificate.
          if (doc.documentType !== 'identity_proof') {
            const records = await tx
              .select()
              .from(vendorDocuments)
              .where(eq(vendorDocuments.vendorId, doc.vendorId))
              .orderBy(desc(vendorDocuments.id));
            const certificates = records.filter(
              (d) => d.documentType !== 'identity_proof'
            );
            const approved = certificates.filter(
              (d) => d.status === 'verified'
            );
            const fssai = approved.find(
              (d) => d.documentType === 'fssai_registration'
            );
            await tx
              .update(vendors)
              .set({
                documentVerificationStatus: approved.length
                  ? 'verified'
                  : certificates.some((d) => d.status === 'pending')
                    ? 'pending'
                    : 'rejected',
                ...(fssai ? { fssaiNumber: fssai.documentNumber } : {}),
              })
              .where(eq(vendors.vendorId, doc.vendorId));
          }
          return updated;
        });
        if (!updatedDoc)
          return res.status(404).json({ error: 'Document not found.' });
        await recalculateAndPersistVendorReputation(updatedDoc.vendorId);
        res.json({ document: updatedDoc });
      } catch (error) {
        apiFailure(req, res, error);
      }
    }
  );

  // Admin: Audit & Moderate Review
  app.post(
    '/api/admin/reviews/:reviewId/moderate',
    requireAuth,
    requireRole(['admin']),
    validate(input.reviewDecision),
    async (req, res) => {
      try {
        const reviewId = Number(req.params.reviewId);
        const { moderationStatus, aiModerationNote } = req.body;
        const [updated] = await db
          .update(reviews)
          .set({
            moderationStatus,
            aiModerationNote:
              aiModerationNote || `Admin audited: set to ${moderationStatus}`,
            updatedAt: new Date(),
          })
          .where(eq(reviews.id, reviewId))
          .returning();

        if (updated) {
          await recalculateAndPersistVendorReputation(updated.vendorId);
        }

        res.json({ review: updated });
      } catch (error) {
        apiFailure(req, res, error);
      }
    }
  );

  // Admin: Investigate & Resolve Complaint
  app.post(
    '/api/admin/complaints/:complaintId/resolve',
    requireAuth,
    requireRole(['admin']),
    validate(input.complaintDecision),
    async (req, res) => {
      try {
        const complaintId = Number(req.params.complaintId);
        const { status, adminResolutionNote, customerWarningBanner } = req.body;
        const [updated] = await db
          .update(complaints)
          .set({
            status,
            adminResolutionNote: adminResolutionNote || null,
            resolvedAt: new Date(),
          })
          .where(eq(complaints.id, complaintId))
          .returning();

        if (updated) {
          if (status === 'confirmed_violation') {
            await db
              .update(vendors)
              .set({
                investigationStatus: 'penalized',
                customerWarningBanner:
                  customerWarningBanner ||
                  'Moderation Notice: A recent customer complaint was confirmed by platform audit.',
                rankingPenaltyReason:
                  adminResolutionNote || 'Confirmed complaint violation',
              })
              .where(eq(vendors.vendorId, updated.vendorId));
          } else if (status === 'dismissed' || status === 'resolved') {
            await db
              .update(vendors)
              .set({
                investigationStatus: 'clear',
                customerWarningBanner: null,
              })
              .where(eq(vendors.vendorId, updated.vendorId));
          }
          await recalculateAndPersistVendorReputation(updated.vendorId);
        }

        res.json({ complaint: updated });
      } catch (error) {
        apiFailure(req, res, error);
      }
    }
  );

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Unknown API route.' });
  });
  app.use('/api', apiErrors);
  return app;
}
async function startServer() {
  const app = createApi();
  if (process.env.CLOUD_SQL_INSTANCE && process.env.CLOUD_SQL_USER) {
    void Promise.all([connectDatabase(), checkFirebaseCredentials()]).catch(
      () =>
        console.warn('Account services not ready. Run npm run check:backend.')
    );
  }
  const PORT = Number(process.env.PORT || 3000);
  if (
    process.env.NODE_ENV !== 'production' &&
    process.env.npm_lifecycle_event !== 'start'
  ) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = app.listen(
    PORT,
    process.env.SNACKIT_HOST ||
      (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1'),
    () => {
      console.log(`Snackit server running on http://localhost:${PORT}`);
    }
  );
  const stop = () =>
    server.close(() => {
      void closeDatabase();
    });
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  void startServer();
