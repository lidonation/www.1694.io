import { z } from 'zod';
import { pageNumber, pageSize } from '../common/validation';
import {
  KINDS_OF_WORK,
  WORK_SUBJECTS,
  type KindOfWork,
  type WorkSubject,
} from './kinds-of-work';

const text = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((value) => !value.includes('\0'));
const instanceId = z.string().regex(/^[a-f0-9]{56}$/);
const kind = z.enum(KINDS_OF_WORK);

/** One thing with a kind of work. */
export interface WorkKey {
  subject: WorkSubject;
  /** The contract that holds a project. Null for a request. */
  instanceId: string | null;
  /** The project ID, or the funding output of a project without one; `<tx hash>#<index>`; or the proposal ID. */
  ref: string;
}

const entry = z
  .strictObject({
    subject: z.enum(WORK_SUBJECTS),
    instanceId: instanceId.nullable(),
    ref: text(500),
    /** For the people who maintain the file. It is not stored. */
    title: text(500),
    kind,
    note: text(5000),
    /** Both null for a suggestion, which is never public. */
    reviewer: text(200).nullable(),
    reviewedOn: z.iso.date().nullable(),
  })
  .refine((e) => (e.subject === 'project') === (e.instanceId !== null), {
    message: 'Only a project has a contract, and it needs one',
  })
  .refine((e) => (e.reviewer === null) === (e.reviewedOn === null), {
    message: 'A review needs a person and a day',
  });

export const kindFileSchema = z
  .strictObject({
    network: z.enum(['mainnet', 'preview', 'preprod']),
    entries: z.array(entry).min(1),
  })
  .refine(
    ({ entries }) =>
      new Set(entries.map((e) => [e.subject, e.instanceId, e.ref].join()))
        .size === entries.length,
    'The same project or request is in the file twice',
  );

export const kindReviewPageSchema = z.object({
  page: pageNumber(1),
  pageSize: pageSize(24),
});
export type KindReviewPageQuery = z.infer<typeof kindReviewPageSchema>;

/** `project:<contract>:<ref>`, `action:<tx hash>#<index>` or `proposal:<ID>`. */
export const workItemId = ({ subject, instanceId, ref }: WorkKey) =>
  [subject, ...(instanceId ? [instanceId] : []), ref].join(':');
export const workItemIdSchema = text(600).transform((id, context): WorkKey => {
  const [, contract, project] = /^project:([a-f0-9]{56}):(.+)$/s.exec(id) ?? [];
  if (project)
    return { subject: 'project', instanceId: contract, ref: project };
  const [, subject, ref] = /^(action|proposal):(.+)$/s.exec(id) ?? [];
  if (ref)
    return {
      subject: subject as Exclude<WorkSubject, 'project'>,
      instanceId: null,
      ref,
    };
  context.addIssue({
    code: 'custom',
    message: 'Not the ID of a project or request',
  });
  return z.NEVER;
});

export const decideKindSchema = z.strictObject({
  kind,
  /** Why the reviewer chose it. Never public. */
  note: text(5000),
  /** The `revision` the reviewer read, so a decision never replaces one they have not seen. */
  revision: z
    .string()
    .regex(/^[1-9]\d{0,18}$/)
    .nullable(),
});
export type DecideKind = z.infer<typeof decideKindSchema>;

export interface KindRow {
  id: string;
  kind: KindOfWork;
  note: string;
  /** Both null for a suggestion. */
  reviewer: string | null;
  reviewedOn: string | null;
}

/** What the table holds for one project or request; a decision answers with it. */
export interface KindReviewState {
  /** The public kind. Null while nobody has confirmed one. */
  current: KindRow | null;
  /** The newest suggestion, while nobody has confirmed a kind. */
  suggestion: KindRow | null;
}

export interface KindReviewSummary extends KindReviewState, WorkKey {
  id: string;
  title: string | null;
  /** When it was funded or submitted. Null when the source has no such date. */
  appearedAt: string | null;
}

export interface KindReviewPage {
  data: KindReviewSummary[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export interface KindReviewRecord extends KindReviewState {
  /** The ID of `current`. Null while there is none. */
  revision: string | null;
  /** Every confirmed kind, newest first, the current one included. */
  history: KindRow[];
}

export interface KindReviewDetail extends KindReviewSummary, KindReviewRecord {
  /** What its author says it is for. Null when there is no text to read. */
  description: string | null;
  /** The governance actions behind it, by canonical ID. */
  actions: string[];
}
