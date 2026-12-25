import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import { apiFailure } from './http.ts';

export interface AuthRequest extends Request {
  authUser?: typeof users.$inferSelect;
  firebaseUser?: DecodedIdToken;
}

export async function verifyFirebase(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  const token = req.headers.authorization?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if (!token) return res.status(401).json({ error: 'Sign in to continue.' });
  try {
    const claims = await adminAuth.verifyIdToken(token, true);
    const provider = claims.firebase?.sign_in_provider;
    const verified =
      provider === 'phone'
        ? Boolean(claims.phone_number)
        : provider === 'google.com' &&
          claims.email_verified === true &&
          !!claims.email;
    if (!verified || !claims.uid)
      return res.status(403).json({
        code: 'SIGN_IN_REQUIRED',
        error: 'Use a verified Google account or phone number.',
      });
    req.firebaseUser = claims;
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code === 'auth/user-disabled')
      return res
        .status(403)
        .json({ code: 'ACCOUNT_DISABLED', error: 'This account is disabled.' });
    if (
      [
        'auth/id-token-expired',
        'auth/id-token-revoked',
        'auth/invalid-id-token',
        'auth/argument-error',
        'auth/user-not-found',
      ].includes(code ?? '')
    ) {
      return res
        .status(401)
        .json({ code: 'SESSION_EXPIRED', error: 'Please sign in again.' });
    }
    return res
      .status(503)
      .json({ error: 'Sign-in verification is temporarily unavailable.' });
  }
  next();
}
export function requireAuth(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  return verifyFirebase(req, res, async () => {
    try {
      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.uid, req.firebaseUser!.uid))
        .limit(1);
      if (!user)
        return res.status(401).json({
          code: 'REGISTRATION_REQUIRED',
          error: 'Complete your registration first.',
        });
      if (user.accountStatus === 'suspended')
        return res
          .status(403)
          .json({ code: 'ACCOUNT_DISABLED', error: 'Account suspended.' });
      req.authUser = user;
      next();
    } catch (error) {
      apiFailure(req, res, error);
    }
  });
}
export function optionalAuth(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  return req.headers.authorization ? requireAuth(req, res, next) : next();
}
export const requireRole =
  (roles: readonly ('customer' | 'vendor' | 'admin')[]) =>
  (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.authUser) return res.status(401).json({ error: 'Please log in.' });
    if (!roles.some((role) => role === req.authUser!.role))
      return res
        .status(403)
        .json({ error: 'This account does not have access.' });
    next();
  };
export function requireCustomer(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  return requireRole(['customer'])(req, res, () => {
    if (!req.authUser!.onboardingCompleted)
      return res.status(403).json({
        code: 'ONBOARDING_REQUIRED',
        error: 'Finish your profile to continue.',
      });
    next();
  });
}
