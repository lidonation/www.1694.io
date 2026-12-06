import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  sendEntityMail,
  smtpSettings,
} from '../entity-messages/entity-mail-transport';

/** Draft v1: delivery is disabled until a human approves this exact wording. */
export const claimConfirmationText = (entity: string, link: string) =>
  `Confirm your email address for your claim to manage ${entity} on 1694.io.\n\nOpen this single-use link to confirm your email address:\n${link}\n\nThe link expires in 24 hours. Confirming your email does not approve your claim. A person at Lido Nation must check it.\n\nIf you did not ask to manage this profile, ignore this email. No claim will enter review without confirmation.\n`;

@Injectable()
export class ClaimMailService {
  constructor(private readonly config: ConfigService) {}

  async send(to: string, entity: string, claimId: string, token: string) {
    const get = (key: string) => this.config.get<string>(key);
    if (
      get('CLAIM_MAIL_ENABLED') !== 'true' ||
      get('CLAIM_MAIL_TEXT_APPROVED') !== 'v1'
    )
      throw new ServiceUnavailableException(
        'Claim confirmation email is not enabled.',
      );
    const settings = smtpSettings(this.config);
    if (!settings)
      throw new ServiceUnavailableException(
        'Claim confirmation email is not configured.',
      );
    let url: URL;
    try {
      url = new URL(get('CLAIM_MAIL_CONFIRM_URL'));
      if (
        url.protocol !== 'https:' ||
        url.username ||
        url.password ||
        url.search ||
        url.hash
      )
        throw new Error();
    } catch {
      throw new ServiceUnavailableException(
        'Claim confirmation page is not configured.',
      );
    }
    // The frontend reads the fragment and POSTs it: tokens never enter access logs or referrers.
    url.hash = new URLSearchParams({ claimId, token }).toString();
    try {
      await sendEntityMail(settings, {
        to,
        subject: 'Confirm your email for an entity claim on 1694.io',
        text: claimConfirmationText(entity, url.toString()),
      });
    } catch {
      throw new ServiceUnavailableException(
        'The confirmation email could not be sent. Please try again.',
      );
    }
  }
}
