import type { ActivityFigures } from '../../../types/activity';
import { urls } from '@/constants/urls';

export function isPulseFigures(value: unknown): value is ActivityFigures {
  if (!value || typeof value !== 'object') return false;
  const f = value as ActivityFigures;
  const choices = [f.votes?.yes, f.votes?.no, f.votes?.abstain];
  // Choices are all counted, or all unknown (null) when the source counts only votes cast.
  const unknownChoices = choices.every((n) => n === null);
  const counts = [
    f.epoch,
    f.votes?.total,
    ...(unknownChoices ? [] : choices),
    f.delegations?.count,
    // Unknown (null) until the gateway serves per-DRep delegation figures.
    ...(f.delegations?.dreps === null ? [] : [f.delegations?.dreps]),
    f.notes?.count,
    f.notes?.dreps,
  ];
  return (
    counts.every((n) => Number.isSafeInteger(n) && n >= 0) &&
    (unknownChoices ||
      (f.votes.yes ?? 0) + (f.votes.no ?? 0) + (f.votes.abstain ?? 0) ===
        f.votes.total) &&
    (f.delegations.lovelace === null ||
      (typeof f.delegations.lovelace === 'string' &&
        /^\d+$/.test(f.delegations.lovelace))) &&
    (f.sourceUpdatedAt === null ||
      (typeof f.sourceUpdatedAt === 'string' &&
        Number.isFinite(Date.parse(f.sourceUpdatedAt))))
  );
}
export async function getPulseFigures(
  signal: AbortSignal,
): Promise<ActivityFigures> {
  const response = await fetch(
    `${urls.baseServerUrl.replace(/\/$/, '')}/misc/activity/figures`,
    {
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      signal,
      headers: { Accept: 'application/json' },
    },
  );
  if (!response.ok) throw new Error('Figures unavailable');
  const figures: unknown = await response.json();
  if (!isPulseFigures(figures)) throw new Error('Invalid figures');
  return figures;
}
