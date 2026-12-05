import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport } from 'nodemailer';
import { z } from 'zod';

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
    const network = get('CARDANO_NETWORK');
    const host = get('CLAIM_MAIL_SMTP_HOST');
    const port = Number(get('CLAIM_MAIL_SMTP_PORT'));
    if (
      !['mainnet', 'preview', 'preprod'].includes(network) ||
      (network !== 'mainnet' && host !== 'sandbox.smtp.mailtrap.io') ||
      !['sandbox.smtp.mailtrap.io', 'live.smtp.mailtrap.io'].includes(host) ||
      ![2525, 587].includes(port) ||
      !get('CLAIM_MAIL_SMTP_USER') ||
      !get('CLAIM_MAIL_SMTP_PASSWORD')
    )
      throw new ServiceUnavailableException(
        'Claim confirmation email is not configured.',
      );
    const from = get('CLAIM_MAIL_FROM_ADDRESS') ?? 'hello@1694.io';
    if (!z.email().safeParse(from).success)
      throw new ServiceUnavailableException('Claim sender is not configured.');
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
    const transport = createTransport({
      host,
      port,
      secure: false,
      requireTLS: true,
      auth: {
        user: get('CLAIM_MAIL_SMTP_USER'),
        pass: get('CLAIM_MAIL_SMTP_PASSWORD'),
      },
      tls: { rejectUnauthorized: true, minVersion: 'TLSv1.2' },
      connectionTimeout: 5000,
      greetingTimeout: 5000,
      socketTimeout: 10000,
      disableFileAccess: true,
      disableUrlAccess: true,
    });
    try {
      await transport.sendMail({
        from: { name: '1694.io', address: from },
        to: { address: to, name: '' },
        subject: 'Confirm your email for an entity claim on 1694.io',
        text: claimConfirmationText(entity, url.toString()),
      });
    } catch {
      // Do not surface SMTP errors, recipients, credentials or confirmation tokens.
      throw new ServiceUnavailableException(
        'The confirmation email could not be sent. Please try again.',
      );
    } finally {
      transport.close();
    }
  }
}
