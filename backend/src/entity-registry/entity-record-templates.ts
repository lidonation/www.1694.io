import { z } from 'zod';

const value = z.string();
const none = z.strictObject({});
const changed = z.strictObject({ old: value.nullable(), new: value });

export const entityRecordTemplates = {
  claim_approved: { author: 'Lido Nation', params: none },
  second_manager_approved: { author: 'Lido Nation', params: none },
  name_changed: { author: 'The entity', params: changed },
  logo_added: { author: 'The entity', params: none },
  logo_changed: { author: 'The entity', params: none },
  website_changed: { author: 'The entity', params: changed },
  link_revoked: {
    author: 'Lido Nation',
    params: z.strictObject({ address: value, reason: value }),
  },
  action_tied: {
    author: 'Lido Nation',
    params: z.strictObject({ title: value }),
  },
  action_untied: {
    author: 'Lido Nation',
    params: z.strictObject({ title: value, reason: value }),
  },
  drep_linked: {
    author: 'Lido Nation',
    params: z.strictObject({ drepId: value }),
  },
  drep_unlinked: {
    author: 'Lido Nation',
    params: z.strictObject({ drepId: value, reason: value }),
  },
  work_added: {
    author: 'Lido Nation',
    params: z.strictObject({ work: value }),
  },
  work_linked: {
    author: 'Lido Nation',
    params: z.strictObject({ work: value, award: value }),
  },
  work_unlinked: {
    author: 'Lido Nation',
    params: z.strictObject({ work: value, award: value }),
  },
  manager_removed: { author: 'Lido Nation', params: none },
  manager_stopped: { author: 'The entity', params: none },
  last_manager_stopped: { author: 'The entity', params: none },
  last_manager_removed: { author: 'Lido Nation', params: none },
  merged: { author: 'Lido Nation', params: z.strictObject({ entry: value }) },
  plutus_link_published: {
    author: 'The entity',
    params: z.strictObject({ address: value, action: value }),
  },
} as const;

type Templates = typeof entityRecordTemplates;
export type EntityRecordTemplateKey = keyof Templates;
export type EntityRecordTemplate = {
  [Key in EntityRecordTemplateKey]: {
    key: Key;
    params: z.infer<Templates[Key]['params']>;
  };
}[EntityRecordTemplateKey];
