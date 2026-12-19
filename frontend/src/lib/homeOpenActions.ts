import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import type { actionTypes } from '@/lib/governanceActionParams';
import type { GovernanceActionsPage } from '@/services/requests/governanceActions.contract';
import type { QueueAction } from '@/services/requests/votingCenter';

export const HOME_OPEN_ACTIONS_LIMIT = 5;
/** Under this much time left, the close is shown as a live countdown. */
export const COUNTDOWN_WINDOW_MS = 5 * 24 * 60 * 60 * 1000;

export type OpenActionRow = {
  id: string;
  title: string | null;
  type: (typeof actionTypes)[number] | null;
  closesAt: string | null;
  epoch: number | null;
};

const closeTime = (row: OpenActionRow) => {
  const time = row.closesAt ? Date.parse(row.closesAt) : NaN;
  return Number.isNaN(time) ? Number.POSITIVE_INFINITY : time;
};

/** Soonest close first; rows without a known close keep their order at the end. */
export function rankByClose(rows: OpenActionRow[]) {
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => closeTime(a.row) - closeTime(b.row) || a.index - b.index)
    .map(({ row }) => row)
    .slice(0, HOME_OPEN_ACTIONS_LIMIT);
}

export function publicOpenRows(page: GovernanceActionsPage): OpenActionRow[] {
  return rankByClose(
    page.data
      .filter((action) => action.status === 'voting')
      .map((action) => ({
        id: action.id,
        title: action.title,
        type: action.type,
        closesAt: action.expirationDate,
        epoch: action.expirationEpoch,
      })),
  );
}

/** The DRep's queue rows they have not voted on yet. */
export function unvotedOpenRows(actions: QueueAction[]): OpenActionRow[] {
  return rankByClose(
    actions
      .filter((action) => action.status.kind === 'open')
      .map((action) => ({
        id: canonicalGovernanceActionId(action.action) ?? action.action,
        title: action.title,
        type: action.type,
        closesAt: action.closesAt,
        epoch: action.expiryEpoch,
      })),
  );
}

export type Countdown = {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
};

/** Time left when it is under the countdown window; null when further out or unknown. */
export function countdown(
  closesAt: string | null,
  now: number,
): Countdown | null {
  const time = closesAt ? Date.parse(closesAt) : NaN;
  if (Number.isNaN(time)) return null;
  const left = time - now;
  if (left >= COUNTDOWN_WINDOW_MS) return null;
  const total = Math.max(0, Math.floor(left / 1000));
  return {
    days: Math.floor(total / 86_400),
    hours: Math.floor((total % 86_400) / 3600),
    minutes: Math.floor((total % 3600) / 60),
    seconds: total % 60,
  };
}

const pad = (value: number) => String(value).padStart(2, '0');

export function formatCountdown({ days, hours, minutes, seconds }: Countdown) {
  const clock = `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  return days ? `${days}d ${clock}` : clock;
}
