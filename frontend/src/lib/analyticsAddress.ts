import type {
  AnalyticsPeriod,
  AnalyticsTab,
  AnalyticsView,
} from '@/components/analytics/analytics.types';

const paths = {
  treasury: '/analytics',
  dreps: '/analytics/dreps',
  'governance-actions': '/analytics/governance-actions',
  'voting-bodies': '/analytics/voting-bodies',
  delegation: '/analytics/delegation',
} as const satisfies Record<AnalyticsTab, string>;

/** Payments before governance: a page below Analytics, not one of its tabs (#922). */
export const earlyTreasuryPath = '/analytics/treasury-before-governance';

export function analyticsHref(tab: AnalyticsTab, query?: URLSearchParams) {
  const search = query?.toString();
  return search ? `${paths[tab]}?${search}` : paths[tab];
}

export function parseEpoch(value: string | undefined) {
  if (!value || !/^\d+$/.test(value)) return null;
  const epoch = Number(value);
  return Number.isSafeInteger(epoch) ? epoch : null;
}

export function writeAnalyticsQuery(
  query: URLSearchParams,
  selection: { period?: AnalyticsPeriod | null; view?: AnalyticsView },
) {
  const next = new URLSearchParams(query);
  if (selection.period === null) {
    next.delete('from');
    next.delete('to');
  } else if (selection.period) {
    next.set('from', String(selection.period.from));
    next.set('to', String(selection.period.to));
  }
  if (selection.view === 'table') next.set('view', 'table');
  if (selection.view === 'chart') next.delete('view');
  return next;
}

function readPeriod(query: URLSearchParams, currentEpoch: number | null) {
  const first = query.getAll('from');
  const last = query.getAll('to');
  const from = parseEpoch(first[0]);
  const requestedTo = parseEpoch(last[0]);
  const dropped: string[] = [];
  const add = (key: string, entries: string[]) => {
    // Bound the user-supplied text displayed inside the notice.
    dropped.push(
      ...entries.slice(0, 2).map((entry) => `${key}=${entry.slice(0, 80)}`),
    );
  };
  if (!first.length || !last.length) {
    add('from', first);
    add('to', last);
  } else {
    if (first.length !== 1 || from === null) add('from', first);
    if (last.length !== 1 || requestedTo === null) add('to', last);
  }
  if (dropped.length || from === null || requestedTo === null)
    return { period: null, dropped, clamped: false };
  if (from > requestedTo) {
    add('from', first);
    add('to', last);
  } else if (currentEpoch !== null && from > currentEpoch) {
    add('from', first);
  }
  const to = Math.min(requestedTo, currentEpoch ?? requestedTo);
  return {
    period: dropped.length ? null : { from, to },
    dropped,
    clamped: !dropped.length && to < requestedTo,
  };
}

export function readAnalyticsAddress(
  pathname: string,
  incoming: URLSearchParams,
  currentEpoch: number | null,
) {
  const path = pathname.replace(/\/$/, '');
  const tab =
    (Object.keys(paths) as AnalyticsTab[]).find((key) => paths[key] === path) ??
    null;
  const {
    period,
    dropped: droppedPeriod,
    clamped,
  } = readPeriod(incoming, currentEpoch);
  const views = incoming.getAll('view');
  const view = views.length === 1 && views[0] === 'table' ? 'table' : 'chart';
  const droppedView =
    view === 'chart'
      ? views.slice(0, 2).map((value) => `view=${value.slice(0, 80)}`)
      : [];
  return {
    tab,
    period,
    view,
    droppedPeriod,
    droppedView,
    replace: Boolean(droppedPeriod.length || droppedView.length || clamped),
    query: writeAnalyticsQuery(incoming, {
      period: droppedPeriod.length || clamped ? period : undefined,
      view: droppedView.length ? view : undefined,
    }),
  } as const;
}
