import { analyticsCalendar, epochBoundary } from '@/lib/analyticsEpochs';
import { CONFIGURED_NETWORK } from '@/constants/urls';

// Wire shape of backend/src/action-surveys/survey-build.contract.ts.
export type QuestionType = 1 | 2 | 3 | 4 | 5 | 6;
type Grid = { min: number; max: number; step?: number };
type QuestionBase = { prompt: string; required: boolean };
export type DraftQuestion = QuestionBase &
  (
    | { type: 1; options: string[] }
    | { type: 2 | 3; options: string[]; min: number; max: number }
    | ({ type: 4 } & Grid)
    | { type: 5; options: string[]; budget: number }
    | {
        type: 6;
        options: string[];
        scale:
          ({ kind: 'numeric' } & Grid) | { kind: 'labels'; labels: string[] };
        requireAll: boolean;
      }
  );
type CloseWire = ({ linked: true } | { endEpoch: number }) & {
  sealed?: { revealRound?: number };
};
export type SurveyDraft = CloseWire & {
  title: string;
  description: string;
  roles: number[];
  questions: DraftQuestion[];
};

export const MAX_QUESTIONS = 128;
export const MAX_OPTIONS = 256;
export const MAX_TEXT_BYTES = 8192;
export const MAX_LABEL_BYTES = 1024;
export const INLINE_LABEL_BYTES = 64;
const QUICKNET_GENESIS = 1692803367;
const QUICKNET_PERIOD = 3;
const calendar = analyticsCalendar[CONFIGURED_NETWORK];
const encoder = new TextEncoder();
export const byteLength = (text: string) => encoder.encode(text).length;
export const estimatedEpoch = (now: number) =>
  calendar.anchorEpoch + Math.floor((now - calendar.anchor) / calendar.length);
export const closesAt = (epoch: number) =>
  epochBoundary(epoch + 1, calendar).getTime();

export function defaultQuestion(type: QuestionType): DraftQuestion {
  const base = { prompt: '', required: false };
  const options = ['', ''];
  switch (type) {
    case 1:
      return { ...base, type, options };
    case 2:
    case 3:
      return { ...base, type, options, min: 1, max: 2 };
    case 4:
      return { ...base, type, min: 0, max: 10, step: 1 };
    case 5:
      return { ...base, type, options, budget: 10 };
    case 6:
      return {
        ...base,
        type,
        options,
        scale: { kind: 'numeric', min: 1, max: 5, step: 1 },
        requireAll: false,
      };
  }
}

export function questionLabels(question: DraftQuestion) {
  return [
    ...('options' in question ? question.options : []),
    ...(question.type === 6 && question.scale.kind === 'labels'
      ? question.scale.labels
      : []),
  ];
}

function gridIssue({ min, max, step = 1 }: Grid) {
  if (!Number.isSafeInteger(step) || step <= 0) return 'positiveStep';
  if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || max < min)
    return 'rangeBounds';
}

export function questionIssue(q: DraftQuestion) {
  if (!q.prompt.trim() || byteLength(q.prompt) > MAX_TEXT_BYTES)
    return 'promptLimit';
  if (
    'options' in q &&
    (q.options.length < 2 || q.options.length > MAX_OPTIONS)
  )
    return 'optionsLimit';
  if (
    questionLabels(q).some(
      (label) => !label.trim() || byteLength(label) > MAX_LABEL_BYTES,
    )
  )
    return 'labelLimit';
  switch (q.type) {
    case 2:
    case 3:
      if (
        !Number.isSafeInteger(q.min) ||
        !Number.isSafeInteger(q.max) ||
        q.min < 0 ||
        q.max < q.min ||
        q.max > q.options.length
      )
        return 'selectionBounds';
      break;
    case 4:
      return gridIssue(q);
    case 5:
      if (!Number.isSafeInteger(q.budget) || q.budget <= 0)
        return 'positiveBudget';
      break;
    case 6:
      if (q.scale.kind === 'labels') {
        if (q.scale.labels.length < 2 || q.scale.labels.length > MAX_OPTIONS)
          return 'scaleLimit';
      } else {
        const issue = gridIssue(q.scale);
        if (issue) return issue;
        if (q.scale.max - q.scale.min < (q.scale.step ?? 1))
          return 'scaleLimit';
      }
  }
}

type CloseInput = {
  current: number;
  actionLifetime?: number;
  end: number;
  linked: boolean;
  sealed: boolean;
  opening: string;
};
export function closeSettings({
  current,
  actionLifetime,
  end: chosen,
  linked,
  sealed,
  opening,
}: CloseInput): {
  end?: number;
  closes?: number;
  submission?: number;
  wire?: CloseWire;
  issue?: 'lifetimeUnavailable' | 'futureClose' | 'earlyOpening';
} {
  if (
    linked &&
    (!actionLifetime ||
      !Number.isSafeInteger(actionLifetime) ||
      actionLifetime <= 0)
  )
    return { issue: 'lifetimeUnavailable' };
  const end = linked ? current + actionLifetime! : chosen;
  const closes = closesAt(end);
  if (!Number.isSafeInteger(end) || end <= current || !Number.isFinite(closes))
    return { issue: 'futureClose' };
  const projected = { end, closes, submission: linked ? current : undefined };
  const after = opening ? Date.parse(opening) : undefined;
  if (
    sealed &&
    after !== undefined &&
    (!Number.isFinite(after) || after < closes)
  )
    return { ...projected, issue: 'earlyOpening' };
  const revealRound =
    sealed && after !== undefined
      ? Math.floor((after / 1000 - QUICKNET_GENESIS) / QUICKNET_PERIOD) + 2
      : undefined;
  return {
    ...projected,
    wire: {
      ...(linked ? { linked: true } : { endEpoch: end }),
      ...(sealed && { sealed: { revealRound } }),
    },
  };
}
