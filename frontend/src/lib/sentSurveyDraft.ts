import { z } from 'zod';
import type { DraftQuestion } from './surveyBuilder';

/** What the survey builder held when its transaction was sent. */
export type SentSurveyDraft = {
  title: string;
  description: string;
  roles: number[];
  questions: DraftQuestion[];
  end?: number;
  sealed: boolean;
  opening: string;
  linked: boolean;
};

const envelope = z.object({
  hash: z.string(),
  draft: z.object({
    title: z.string(),
    description: z.string(),
    roles: z.array(z.number().int()),
    // This browser wrote them from the builder's own state; the builder re-checks every rule.
    questions: z.array(
      z.custom<DraftQuestion>(
        (value) =>
          typeof (value as DraftQuestion | null)?.type === 'number' &&
          typeof (value as DraftQuestion | null)?.prompt === 'string',
      ),
    ),
    end: z.number().int().optional(),
    sealed: z.boolean(),
    opening: z.string(),
    linked: z.boolean(),
  }),
});
const key = '1694.surveyBuilder.sent.v1';

/** Kept until the survey is on chain, so a refused one can be signed again. */
export function saveSentSurveyDraft(hash: string, draft: SentSurveyDraft) {
  try {
    localStorage.setItem(key, JSON.stringify({ hash, draft }));
  } catch {
    // Without storage a refused survey has to be written again.
  }
}

export function readSentSurveyDraft(hash: string): SentSurveyDraft | null {
  try {
    const saved = envelope.safeParse(
      JSON.parse(localStorage.getItem(key) ?? 'null'),
    );
    return saved.success && saved.data.hash === hash ? saved.data.draft : null;
  } catch {
    return null;
  }
}

export function clearSentSurveyDraft(hash: string) {
  if (!readSentSurveyDraft(hash)) return;
  try {
    localStorage.removeItem(key);
  } catch {
    // Nothing to clear when storage is blocked.
  }
}
