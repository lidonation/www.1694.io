import { RuntimeConfigService } from '../runtime-config/runtime-config.service';
import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  sendEntityMail,
  smtpSettings,
} from '../entity-messages/entity-mail-transport';
import type { MessageLocale } from '../entity-messages/entity-message.contract';
import {
  claimConfirmationCopy,
  claimConfirmationText,
} from './claim-mail-copy';

@Injectable()
export class ClaimMailService {
  constructor(
    private readonly config: ConfigService,
    @Inject(RuntimeConfigService)
    private readonly runtimeConfig: Pick<RuntimeConfigService, 'isEnabled'>,
  ) {}

  async send(
    to: string,
    entity: string,
    claimId: string,
    token: string,
    locale: MessageLocale = 'en',
  ) {
    const get = (key: string) => this.config.get<string>(key);
    const approvals = new Set(
      get('CLAIM_MAIL_TEXT_APPROVED')
        ?.split(',')
        .map((entry) => entry.trim()),
    );
    if (
      !this.runtimeConfig.isEnabled('claim-mail') ||
      !approvals.has(claimConfirmationCopy.en.version)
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
    const approvedLocale = approvals.has(
      `${locale}:${claimConfirmationCopy[locale].version}`,
    )
      ? locale
      : 'en';
    try {
      await sendEntityMail(settings, {
        to,
        subject: claimConfirmationCopy[approvedLocale].subject,
        text: claimConfirmationText(entity, url.toString(), approvedLocale),
      });
    } catch {
      throw new ServiceUnavailableException(
        'The confirmation email could not be sent. Please try again.',
      );
    }
  }
}
