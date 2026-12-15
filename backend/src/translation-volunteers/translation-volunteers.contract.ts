import { z } from 'zod';

// Keep this projection in sync with frontend/scripts/weblate/reviewers.json.
export const reviewLanguages = {
  de: { code: 'de', group: 'Review German' },
  ja: { code: 'ja', group: 'Review Japanese' },
  sw: { code: 'sw', group: 'Review Swahili' },
  zh: { code: 'zh_Hans', group: 'Review Simplified Chinese' },
  vi: { code: 'vi', group: 'Review Vietnamese' },
} as const;
export const volunteerInput = z.strictObject({
  username: z
    .string()
    .max(160)
    .trim()
    .regex(/^[\w.@+-]{1,150}$/),
  locale: z.custom<keyof typeof reviewLanguages>(
    (value) =>
      typeof value === 'string' && Object.hasOwn(reviewLanguages, value),
    'Select a supported target language',
  ),
});
export type VolunteerInput = z.infer<typeof volunteerInput>;

export type ReviewerCounts = Record<keyof typeof reviewLanguages, number>;
export type ReviewerMetrics =
  | { state: 'available' | 'stale'; observedAt: string; counts: ReviewerCounts }
  | { state: 'unavailable' };
