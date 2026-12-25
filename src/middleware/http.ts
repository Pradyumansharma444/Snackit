import type {
  Express,
  Request,
  Response,
  ErrorRequestHandler,
  RequestHandler,
} from 'express';
import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import type { ZodType } from 'zod';

export function configureHttp(app: Express) {
  app.disable('x-powered-by');
  app.use(
    helmet({
      // Keep Firebase popup, reCAPTCHA, Maps and Vite's development scripts compatible.
      contentSecurityPolicy: false,
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
      strictTransportSecurity: process.env.APP_URL?.startsWith('https://')
        ? { maxAge: 31536000, includeSubDomains: false }
        : false,
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      xFrameOptions: { action: 'deny' },
    })
  );
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    res.set(
      'Content-Security-Policy',
      "default-src 'none'; frame-ancestors 'none'; base-uri 'none'"
    );
    next();
  });
  const limit = (count: number) =>
    rateLimit({
      windowMs: 60000,
      limit: count,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      message: {
        error: 'Too many requests. Please wait a minute and try again.',
      },
    });
  app.use('/api', limit(300));
  app.use('/api/auth', limit(30), express.json({ limit: '12kb' }));
  app.use('/api', express.json({ limit: '128kb' }));
}

export const validate =
  (schema: ZodType): RequestHandler =>
  (req, res, next) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Check the details and try again.',
        field: parsed.error.issues[0]?.path.slice(0, 2).join('.'),
      });
      return;
    }
    req.body = parsed.data;
    next();
  };

// Database and provider exceptions may include SQL parameters. Log only the route template
// and an allowlisted classification. Never serialize the original error or request.
export function apiFailure(req: Request, res: Response, error: unknown) {
  let cause = error;
  let status = 500;
  for (let i = 0; i < 5 && cause instanceof Error; i++) {
    const code = (cause as NodeJS.ErrnoException).code;
    if (code === '23505') status = 409;
    if (
      [
        'ETIMEDOUT',
        'ECONNREFUSED',
        'ECONNRESET',
        'ENOTFOUND',
        'EAI_AGAIN',
        '28P01',
        '57P01',
        '53300',
        '57014',
        '42P01',
      ].includes(code ?? '') ||
      /timeout|database not initialized|connection terminated/i.test(
        cause.message
      )
    )
      status = 503;
    cause = cause.cause;
  }
  console.error(
    'API request failed',
    req.method,
    req.route?.path ?? 'unknown',
    status
  );
  return res.status(status).json({
    error:
      status === 409
        ? 'This record already exists. Refresh and try again.'
        : 'Snackit is temporarily unavailable. Please try again later.',
  });
}

export const apiErrors: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error?.type === 'entity.too.large') {
    res.status(413).json({ error: 'Request is too large.' });
    return;
  }
  if ([400, 415].includes(error?.status)) {
    res.status(error.status).json({ error: 'Use a valid JSON request.' });
    return;
  }
  apiFailure(req, res, error);
};
