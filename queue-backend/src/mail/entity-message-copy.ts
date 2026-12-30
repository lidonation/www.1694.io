import { createHash } from 'node:crypto';
import type {
  MessageKey,
  MessageLocale,
} from '../governance-core/entity-messages/entity-message.contract';
import {
  translatedCopy,
  translatedFields,
  translatedSubjects,
} from './entity-message-translations';

const en = {
  claim_review_started:
    'Your claim is being checked. Started {date}. A person at Lido Nation may write to you at {email}.',
  claim_approved:
    'Your claim was approved on {date}. You now manage this profile: add your details, then link a wallet if you want to.',
  second_manager_approved:
    'A second manager was approved for {entity} on {date}: {name}, {role}.',
  claim_declined:
    'Your claim was declined on {date}. The reason, in the reviewer\'s words: "{reason}".\n\nStart a new claim: {profileUrl}\nAsk for another look: {disputeUrl}',
  someone_asked:
    'Someone asked to manage this profile too. On {date} another account sent a claim. You are told who it is only if it is approved. If you think it is wrong, raise a dispute.',
  dispute_closed_changed:
    'Your dispute about {entity} was closed on {date}. What changed: "{words}".',
  dispute_closed_unchanged:
    'Your dispute about {entity} was closed on {date} with no change: "{words}".',
  detail_approved: '{field}: approved, shows now.',
  detail_refused:
    '{field}: refused. The reason, in the reviewer\'s words: "{reason}".',
  link_published: 'Your link was published on {date}.',
  link_refused:
    'Proof failed. The reason, in the reviewer\'s words: "{reason}".',
  link_revoked: 'Revoked by Lido Nation, {date}. The reason: "{reason}".',
  action_tied: 'The action "{title}" is now listed on your profile.',
  tie_refused:
    'We did not tie "{title}" to your profile. The reason, in the reviewer\'s words: "{reason}".',
  action_untied:
    'The action "{title}" is no longer listed on your profile: untied by Lido Nation on {date}. The reason: "{reason}" If this is wrong, raise a dispute.',
  manager_removed:
    'You no longer manage {entity}: removed by Lido Nation on {date}. The reason: "{reason}".',
  manager_removed_other:
    'A manager of {entity} was removed by Lido Nation on {date}.',
  manager_stopped_other: 'A manager of {entity} stopped managing it on {date}.',
  last_manager_stopped:
    'You stopped managing {entity} on {date}. The profile is not claimed now; you can claim it again.',
  work_listed:
    'Your suggestion "{work}" was approved. It is now on record in your Body of work.',
  work_unlinked:
    'You reported a wrong link. "{work}" is no longer linked to "{award}" in your Body of work.',
  work_refused:
    'We checked your request about "{work}" and changed nothing in your Body of work. The reason, in the reviewer\'s words: "{reason}".',
  merged: '{source} was merged into {target} on {date}.',
};

export const templates: Record<MessageLocale, Record<MessageKey, string>> = {
  en,
  ...translatedCopy,
};
const subjects = {
  en: 'An update about an entity on 1694.io',
  ...translatedSubjects,
};
const fields = {
  en: { name: 'Name', logo: 'Logo', website: 'Website' },
  ...translatedFields,
};

export function approvalVersion(locale: MessageLocale, key: MessageKey) {
  return (
    'v1:' +
    createHash('sha256')
      .update(
        JSON.stringify([
          locale,
          key,
          subjects[locale],
          templates[locale][key],
          ...(key === 'detail_approved' || key === 'detail_refused'
            ? [fields[locale]]
            : []),
        ]),
      )
      .digest('hex')
  );
}

export function renderMessage(
  locale: MessageLocale,
  key: MessageKey,
  values: Record<string, unknown>,
) {
  return {
    subject: subjects[locale],
    text: templates[locale][key].replace(
      /\{(\w+)\}/g,
      (_match, field: string) => {
        const value = values[field];
        if (typeof value !== 'string')
          throw new Error('Entity message value missing');
        if (
          field === 'field' &&
          (value === 'name' || value === 'logo' || value === 'website')
        )
          return fields[locale][value];
        return value;
      },
    ),
  };
}
