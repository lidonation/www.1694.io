import { z } from 'zod';
import axiosInstance from '@/services/axiosInstance';
import type { GovernanceIdentity } from '@/auth/governanceSession';

const questionDraft = z.object({
  skipped: z.boolean().optional(),
  choices: z.array(z.number().int()).optional(),
  number: z.string().optional(),
  values: z.record(z.string(), z.string()).optional(),
});
const progress = z.object({
  drafts: z.record(z.string(), questionDraft),
  position: z.number().int(),
  rationale: z.string().nullable(),
});
const response = z.object({
  progress: z.object({ progress, updatedAt: z.string() }).nullable(),
});
export type SurveyAnswerProgress = z.infer<typeof progress>;
type SurveyRef = { tx_hash: string; survey_index: number };

export const canSaveSurveyProgress = (identity: GovernanceIdentity) =>
  identity.role !== 'keyholder';
const path = ({ tx_hash, survey_index }: SurveyRef) =>
  `/surveys/${tx_hash}/${survey_index}/answer-progress`;
const params = ({ role, credential }: GovernanceIdentity) => ({
  role,
  credential,
});

export async function readSurveyProgress(
  survey: SurveyRef,
  identity: GovernanceIdentity,
  signal?: AbortSignal,
) {
  const { data } = await axiosInstance.get(path(survey), {
    signal,
    params: params(identity),
  });
  return response.parse(data).progress?.progress ?? null;
}

export async function writeSurveyProgress(
  survey: SurveyRef,
  identity: GovernanceIdentity,
  value: SurveyAnswerProgress,
) {
  await axiosInstance.put(path(survey), value, { params: params(identity) });
}

export async function clearSurveyProgress(
  survey: SurveyRef,
  identity: GovernanceIdentity,
) {
  await axiosInstance.delete(path(survey), { params: params(identity) });
}

const browserKey = (
  { tx_hash, survey_index }: SurveyRef,
  { role, credential }: GovernanceIdentity,
) => `1694:survey-progress:${tx_hash}#${survey_index}:${role}:${credential}`;

/**
 * Where progress is kept. Keyholders have no Voting Center session, so theirs
 * stays in the page. Sealed answers must stay secret until the reveal, so they
 * are kept in this browser only. Everyone else saves to their account and can
 * resume on any device.
 */
export function surveyProgressStore(
  survey: SurveyRef & { submission_mode?: number | null },
  identity: GovernanceIdentity,
) {
  if (!canSaveSurveyProgress(identity))
    return {
      where: 'page' as const,
      read: async (_signal?: AbortSignal) => null,
      write: async (_value: SurveyAnswerProgress) => undefined,
      clear: async () => undefined,
    };
  if (survey.submission_mode !== 1)
    return {
      where: 'account' as const,
      read: (signal?: AbortSignal) =>
        readSurveyProgress(survey, identity, signal),
      write: (value: SurveyAnswerProgress) =>
        writeSurveyProgress(survey, identity, value),
      clear: () => clearSurveyProgress(survey, identity),
    };
  const key = browserKey(survey, identity);
  return {
    where: 'browser' as const,
    read: async () => {
      const saved = progress.safeParse(
        JSON.parse(window.localStorage.getItem(key) ?? 'null'),
      );
      return saved.success ? saved.data : null;
    },
    write: async (value: SurveyAnswerProgress) =>
      window.localStorage.setItem(key, JSON.stringify(value)),
    clear: async () => window.localStorage.removeItem(key),
  };
}
