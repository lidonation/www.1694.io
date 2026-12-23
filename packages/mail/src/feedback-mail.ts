import type { ConfigService } from '@nestjs/config';
import { createHash, createHmac } from 'node:crypto';
import { smtpSettings } from './entity-mail-transport';
import { feedbackMailVersion } from './feedback-mail-copy';

/** The backend queues no further confirmation for a contact once these are used. */
export const MAX_CONFIRMATIONS = 4;

type Switches = {
  isEnabled(id: 'feedback-intake' | 'feedback-mail'): boolean;
};

export type FeedbackMailSettings = {
  secret: string;
  project: string;
  page: URL;
  smtp: NonNullable<ReturnType<typeof smtpSettings>>;
};

/** Why feedback mail is held back. */
export type FeedbackMailHold =
  'switched-off' | 'text-not-approved' | 'not-configured';

export const feedbackMailActive = (switches: Switches) =>
  switches.isEnabled('feedback-intake') && switches.isEnabled('feedback-mail');

/** What sending needs, or why mail is held back. The backend and the queue must agree on this. */
export function feedbackMailSettings(
  config: ConfigService,
  switches: Switches,
): FeedbackMailSettings | FeedbackMailHold {
  const get = (key: string) => config.get<string>(key);
  if (!feedbackMailActive(switches)) return 'switched-off';
  if (get('COMMUNITY_FEEDBACK_MAIL_TEXT_APPROVED') !== feedbackMailVersion)
    return 'text-not-approved';
  const secret = get('COMMUNITY_FEEDBACK_MAIL_SECRET');
  const webhook = get('COMMUNITY_FEEDBACK_MAIL_WEBHOOK_SECRET');
  const project = get('COMMUNITY_FEEDBACK_GITLAB_PROJECT');
  if (
    !secret ||
    secret.length < 32 ||
    !webhook ||
    webhook.length < 32 ||
    !project ||
    !/^[\w-]+(?:\.[\w-]+)*(?:\/[\w-]+(?:\.[\w-]+)*)+$/.test(project)
  )
    return 'not-configured';
  const smtp = smtpSettings(config);
  if (!smtp) return 'not-configured';
  try {
    const page = new URL(get('COMMUNITY_FEEDBACK_MAIL_PAGE_URL'));
    if (
      page.protocol !== 'https:' ||
      page.username ||
      page.password ||
      page.search ||
      page.hash
    )
      return 'not-configured';
    return { secret, project, page, smtp };
  } catch {
    return 'not-configured';
  }
}

/** Only this digest is stored; the link in the mail carries the token. */
export const mailTokenDigest = (token: string) =>
  createHash('sha256').update(token).digest('hex');

export const feedbackStopToken = (
  secret: string,
  project: string,
  id: string,
) =>
  createHmac('sha256', secret)
    .update(`stop:${project}:${id.toLowerCase()}`)
    .digest('hex');
