export const ACTION_STAGES = [
  'opened',
  'survey',
  'final-epoch',
  'final-day',
] as const;
export type ActionStage = (typeof ACTION_STAGES)[number];

/** Reminders start once less than this is left before voting ends. */
export const FINAL_DAY_MS = 24 * 60 * 60 * 1000;

export interface OpenAction {
  ref: string;
  /** The last epoch votes count in. */
  expiry: number;
  /** When voting ends; null when the epoch length could not be read. */
  closesAt: Date | null;
  /** A Stakeholder survey delegators can answer. */
  survey: boolean;
}

export interface ActionPlan {
  /** Stages to record without telling anyone. */
  seed: { ref: string; stage: ActionStage }[];
  /** Stages whose notices are due now. */
  produce: { ref: string; stage: ActionStage }[];
}

/**
 * Which notices each open action is due. `done` holds `ref:stage` receipts. On the
 * first run every action and survey already open is recorded silently, so turning
 * the producer on does not announce the whole backlog; reminders are still sent.
 */
export function planActionNotices(
  actions: readonly OpenAction[],
  done: ReadonlySet<string>,
  { epoch, now, firstRun }: { epoch: number; now: Date; firstRun: boolean },
): ActionPlan {
  const plan: ActionPlan = { seed: [], produce: [] };
  const due = (ref: string, stage: ActionStage) => !done.has(`${ref}:${stage}`);
  for (const action of actions) {
    const { ref } = action;
    if (action.expiry < epoch) continue;
    if (due(ref, 'opened'))
      plan[firstRun ? 'seed' : 'produce'].push({ ref, stage: 'opened' });
    if (action.survey && due(ref, 'survey'))
      plan[firstRun ? 'seed' : 'produce'].push({ ref, stage: 'survey' });
    if (action.expiry !== epoch) continue;
    const left = action.closesAt
      ? action.closesAt.getTime() - now.getTime()
      : null;
    if (left !== null && left <= 0) continue;
    const finalDay = left !== null && left <= FINAL_DAY_MS;
    if (finalDay && due(ref, 'final-day')) {
      plan.produce.push({ ref, stage: 'final-day' });
      // One reminder at a time: the epoch reminder is not sent late.
      if (due(ref, 'final-epoch'))
        plan.seed.push({ ref, stage: 'final-epoch' });
    } else if (!finalDay && due(ref, 'final-epoch')) {
      plan.produce.push({ ref, stage: 'final-epoch' });
    }
  }
  return plan;
}
