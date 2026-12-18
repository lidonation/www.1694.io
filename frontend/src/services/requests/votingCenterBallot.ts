import { z } from 'zod';
import axiosInstance from '@/services/axiosInstance';
import { choice } from './votingCenter';
import {
  checklistDraftSchema,
  type ChecklistDraft,
} from '@/lib/votingCenter/constitutionChecklist.types';

const entry = z.object({
  action: z.string(),
  choice,
  rationale: z.object({ url: z.string(), hash: z.string() }).nullable(),
  includeSurvey: z.boolean(),
  inBallot: z.boolean(),
  rationaleDraft: z.string().nullish(),
  rationaleChecklist: checklistDraftSchema.nullish().catch(null),
  removedReason: z
    .enum(['closed', 'enacted', 'dropped', 'draft_deleted'])
    .nullable(),
});
const ballot = z.object({ entries: z.array(entry) });
export type BallotEntry = z.infer<typeof entry>;
export type BallotChoice = Omit<
  BallotEntry,
  'action' | 'removedReason' | 'rationaleDraft' | 'rationaleChecklist'
>;
export type BallotRole = 'drep' | 'spo' | 'committee';
const path = '/voting-center/ballot';
const identity = (credential: string, role: BallotRole) =>
  role === 'drep' ? { credential } : { credential, role };
export async function readBallot(
  credential: string,
  signal?: AbortSignal,
  role: BallotRole = 'drep',
) {
  const { data } = await axiosInstance.get(path, {
    signal,
    params: identity(credential, role),
  });
  return ballot.parse(data);
}
export async function writeBallot(
  credential: string,
  action: string,
  value: BallotChoice,
  role: BallotRole = 'drep',
) {
  const { data } = await axiosInstance.put(
    `${path}/${encodeURIComponent(action)}`,
    value,
    { params: identity(credential, role) },
  );
  return ballot.parse(data);
}

export async function removeBallotVote(
  credential: string,
  action: string,
  expected: BallotChoice,
  role: BallotRole = 'drep',
) {
  const { data } = await axiosInstance.post(
    `${path}/${encodeURIComponent(action)}/remove`,
    {
      choice: expected.choice,
      rationale: expected.rationale,
      includeSurvey: expected.includeSurvey,
      inBallot: expected.inBallot,
    },
    { params: identity(credential, role) },
  );
  return ballot.parse(data);
}

export async function attachCommitteeRationale(
  credential: string,
  action: string,
  text: string,
  rationale: NonNullable<BallotChoice['rationale']>,
) {
  const { data } = await axiosInstance.put(
    `${path}/${encodeURIComponent(action)}/rationale`,
    { text, rationale },
    { params: identity(credential, 'committee') },
  );
  return ballot.parse(data);
}

/** Leaving `checklist` out keeps the stored checklist; `null` clears it. */
export async function writeRationaleDraft(
  credential: string,
  action: string,
  text: string,
  role: BallotRole = 'drep',
  checklist?: ChecklistDraft | null,
) {
  const { data } = await axiosInstance.put(
    `${path}/${encodeURIComponent(action)}/rationale-draft`,
    checklist === undefined ? { text } : { text, checklist },
    { params: identity(credential, role) },
  );
  return ballot.parse(data);
}
