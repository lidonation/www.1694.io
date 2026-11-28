import type { INestApplication } from '@nestjs/common';
import type { CookieOptions, Request, Response } from 'express';

export const SESSION_COOKIE = '__Host-session1694';
export const SESSION_LIFETIME_SECONDS = 24 * 60 * 60;
export const REMEMBERED_SESSION_LIFETIME_SECONDS =
  14 * SESSION_LIFETIME_SECONDS;
export const sessionCookieOptions: CookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: 'lax',
  path: '/',
};

export interface SessionInfo {
  stakeKey: string;
  loginMethod: string;
  expiresAt: string;
}

export function sessionCookieExtractor(req: Request): string | null {
  const values = (req.headers.cookie ?? '')
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${SESSION_COOKIE}=`));
  if (values.length !== 1) return null;
  try {
    return (
      decodeURIComponent(values[0].slice(SESSION_COOKIE.length + 1)) || null
    );
  } catch {
    return null;
  }
}

export function configureSessionSecurity(
  app: INestApplication,
  configuredOrigins: string | undefined,
) {
  const origins = configuredOrigins?.split(',').map((value) => value.trim());
  if (
    !origins?.length ||
    origins.some((origin) => {
      try {
        const url = new URL(origin);
        return (
          !['https:', 'http:'].includes(url.protocol) || url.origin !== origin
        );
      } catch {
        return true;
      }
    })
  )
    throw new Error('AUTH_ALLOWED_ORIGINS must list exact site origins');

  app.enableCors({ origin: origins, credentials: true });
  app.use((req: Request, res: Response, next: () => void) => {
    if (
      !['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
      (!req.headers.origin || !origins.includes(req.headers.origin))
    ) {
      res.status(403).json({ statusCode: 403, message: 'Origin not allowed' });
      return;
    }
    next();
  });
}
