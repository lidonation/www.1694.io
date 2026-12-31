import type { MessageLocale } from '../../notifications/shared/message-locale';

export {
  messageLocaleSchema,
  type MessageLocale,
} from '../../notifications/shared/message-locale';

export const messageFields = {
  claim_review_started: ['date', 'email'],
  claim_approved: ['date'],
  second_manager_approved: ['entity', 'date', 'name', 'role'],
  claim_declined: ['date', 'reason', 'profileUrl', 'disputeUrl'],
  someone_asked: ['date'],
  dispute_closed_changed: ['entity', 'date', 'words'],
  dispute_closed_unchanged: ['entity', 'date', 'words'],
  detail_approved: ['field'],
  detail_refused: ['field', 'reason'],
  link_published: ['date'],
  link_refused: ['reason'],
  link_revoked: ['date', 'reason'],
  action_tied: ['title'],
  tie_refused: ['title', 'reason'],
  action_untied: ['title', 'date', 'reason'],
  manager_removed: ['entity', 'date', 'reason'],
  manager_removed_other: ['entity', 'date'],
  manager_stopped_other: ['entity', 'date'],
  last_manager_stopped: ['entity', 'date'],
  work_listed: ['work'],
  work_unlinked: ['work', 'award'],
  work_refused: ['work', 'reason'],
  merged: ['source', 'target', 'date'],
} as const;

export type MessageKey = keyof typeof messageFields;
export type MessageValues<K extends MessageKey> = Record<
  (typeof messageFields)[K][number],
  string
>;

export type MessageRecipient = {
  kind: 'claim' | 'manager' | 'dispute';
  reference: string;
  email: string;
  locale: MessageLocale;
};
