import type { INestApplication } from '@nestjs/common';
import type { CookieOptions, Request, Response } from 'express';
import { createHash } from 'node:crypto';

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

function cookiesNamed(req: Request, name: string): string[] {
  return (req.headers.cookie ?? '')
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${name}=`));
}

/** The value of the one cookie called `name`; null when absent, repeated or malformed. */
export function singleCookie(req: Request, name: string): string | null {
  const values = cookiesNamed(req, name);
  if (values.length !== 1) return null;
  try {
    return decodeURIComponent(values[0].slice(name.length + 1)) || null;
  } catch {
    return null;
  }
}

/** Whether the request names the cookie at all, even with a value that is not usable. */
export function sendsCookie(req: Request, name: string): boolean {
  return cookiesNamed(req, name).length > 0;
}

export function sessionCookieExtractor(req: Request): string | null {
  return singleCookie(req, SESSION_COOKIE);
}

/** A request that passed the JWT cookie guard. */
export type SignedInRequest = Request & { user: { stakeKey: string } };

/**
 * The signed-in stake key and a SHA-256 fingerprint of the session cookie, which
 * bound challenges (donor naming, wallet links) are tied to.
 */
export function boundSession(req: SignedInRequest): {
  stakeKey: string;
  sessionId: string;
} {
  return {
    stakeKey: req.user.stakeKey,
    sessionId: createHash('sha256')
      .update(sessionCookieExtractor(req) ?? '')
      .digest('hex'),
  };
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

  app.enableCors({
    origin: origins,
    credentials: true,
    // Browsers hide this header from other origins unless it is listed.
    exposedHeaders: ['Retry-After'],
  });
  app.use((req: Request, res: Response, next: () => void) => {
    // This server-to-server route authenticates with its own configured secret, never a session.
    const feedbackWebhook =
      req.method === 'POST' &&
      req.path === '/footer/community-feedback/mail/event' &&
      typeof req.headers['x-gitlab-token'] === 'string';
    const notificationWebhook =
      req.method === 'POST' &&
      ((req.path === '/notification-events/adder' &&
        typeof req.headers.authorization === 'string') ||
        (req.path === '/notification-events/telegram' &&
          typeof req.headers['x-telegram-bot-api-secret-token'] === 'string'));
    // Mail servers send no Origin; the signature or the token in the path is the authority.
    const emailWebhook =
      req.method === 'POST' &&
      ((req.path === '/notification-email/events' &&
        typeof req.headers['mailtrap-signature'] === 'string') ||
        /^\/notification-email\/unsubscribe\/[0-9a-f.-]+$/.test(req.path));
    // AI agents outside a browser send no Origin. This route reads no session,
    // and a browser always sends one.
    const mcpWithoutOrigin =
      /^\/mcp\/?$/i.test(req.path) && req.headers.origin === undefined;
    if (
      !feedbackWebhook &&
      !emailWebhook &&
      !notificationWebhook &&
      !mcpWithoutOrigin &&
      !['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
      (!req.headers.origin || !origins.includes(req.headers.origin))
    ) {
      res.status(403).json({ statusCode: 403, message: 'Origin not allowed' });
      return;
    }
    next();
  });
}
