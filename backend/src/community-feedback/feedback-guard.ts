import {
  HttpException,
  Injectable,
  Logger,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { outboundFetch } from '../common/http/shared/http-client';
import type { FeedbackSubmission } from './community-feedback.contract';

const verifyUrl = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const minAge = 3000;
const maxAge = 2 * 3_600_000;
const maxLinks = 3;
const verdict = z.object({
  success: z.boolean(),
  'error-codes': z.array(z.string()).default([]),
});
// These say our setup or Turnstile is at fault, not the visitor.
const ourFault = new Set([
  'missing-input-secret',
  'invalid-input-secret',
  'bad-request',
  'internal-error',
]);

type Refusal = 'spam' | 'form-expired' | 'too-fast' | 'links' | 'verification';
const refuse = (code: Refusal) => new UnprocessableEntityException({ code });

/** Turns spam away before a report is saved, sent or counted. */
@Injectable()
export class FeedbackGuard {
  private readonly logger = new Logger(FeedbackGuard.name);

  constructor(private readonly config: ConfigService) {}

  private settings() {
    const siteKey = this.config.get<string>(
      'COMMUNITY_FEEDBACK_TURNSTILE_SITE_KEY',
    );
    const secret = this.config.get<string>(
      'COMMUNITY_FEEDBACK_TURNSTILE_SECRET',
    );
    return siteKey && secret ? { siteKey, secret } : null;
  }

  configured() {
    return this.settings() !== null;
  }

  private sign(issued: string) {
    return createHmac('sha256', this.config.getOrThrow<string>('JWT_SECRET'))
      .update(`community-feedback:form:${issued}`)
      .digest('hex');
  }

  /** What the drawer needs to send a report, or null while Turnstile is unset. */
  form() {
    const settings = this.settings();
    if (!settings) return null;
    const issued = String(Date.now());
    return {
      token: `${issued}.${this.sign(issued)}`,
      siteKey: settings.siteKey,
    };
  }

  async check(input: FeedbackSubmission) {
    if (input.website) throw refuse('spam');
    this.checkToken(input.formToken);
    const links = [input.title, input.details, input.more, input.page]
      .join('\n')
      .match(/https?:\/\/(?:www\.)?|\bwww\./gi);
    if (links && links.length > maxLinks) throw refuse('links');
    await this.checkVisitor(input.turnstile);
  }

  private checkToken(token: string) {
    const [, issued, signature] =
      /^(\d{13})\.([a-f0-9]{64})$/.exec(token) ?? [];
    if (
      !issued ||
      !timingSafeEqual(Buffer.from(signature), Buffer.from(this.sign(issued)))
    )
      throw refuse('form-expired');
    const age = Date.now() - Number(issued);
    if (age > maxAge) throw refuse('form-expired');
    if (age < minAge) throw refuse('too-fast');
  }

  private async checkVisitor(response: string) {
    if (!response) throw refuse('verification');
    const result = await this.verify(response).catch((): null => null);
    if (result?.success) return;
    const fault = result?.['error-codes'].find((code) => ourFault.has(code));
    if (result && !fault) throw refuse('verification');
    this.logger.warn(`Turnstile check unavailable: ${fault ?? 'unreachable'}`);
    throw new HttpException({ code: 'verification-unavailable' }, 503);
  }

  private async verify(response: string) {
    const answer = await outboundFetch(verifyUrl, {
      upstream: 'turnstile',
      cache: { bypass: true },
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: this.settings()?.secret, response }),
    });
    // A refused token is also answered with 200; anything else is an outage,
    // except a 400, which carries the error codes.
    if (!answer.ok && answer.status !== 400) return null;
    return verdict.parse(await answer.json());
  }
}
