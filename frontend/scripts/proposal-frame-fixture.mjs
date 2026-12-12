import { readFileSync } from 'node:fs';

const catalogue = JSON.parse(
  readFileSync(
    new URL(
      '../../backend/src/funding-groups/data/catalogue.json',
      import.meta.url,
    ),
    'utf8',
  ),
);
const list = JSON.parse(
  readFileSync(
    new URL('../cypress/fixtures/cycle-proposal-list.json', import.meta.url),
    'utf8',
  ),
);
const groups = catalogue.groups.map((group) => ({
  ...group,
  cycles: catalogue.cycles
    .filter((cycle) => cycle.groupSlug === group.slug)
    .map((cycle) => ({ ...cycle, hasRecords: true })),
  defaultCycle:
    catalogue.cycles.filter((cycle) => cycle.groupSlug === group.slug).at(-1)
      ?.slug ?? null,
}));
const scopeKeys = [
  'group',
  'cycle',
  'search',
  'sort',
  'order',
  'onchain',
  'page',
];

function cycleList(params) {
  const group = groups.find((g) => g.slug === params.get('group')) ?? groups[0];
  const cycle =
    group.cycles.find((c) => c.slug === params.get('cycle')) ??
    group.cycles.find((c) => c.slug === group.defaultCycle);
  const corrections = {};
  if (
    params.has('group') &&
    !groups.some((g) => g.slug === params.get('group'))
  )
    corrections.group = params.get('group');
  if (
    params.has('cycle') &&
    !group.cycles.some((c) => c.slug === params.get('cycle'))
  )
    corrections.cycle = params.get('cycle');
  const known = [...scopeKeys, ...group.filters.map((filter) => filter.key)];
  return {
    ...structuredClone(list),
    group: group.slug,
    groupName: group.name,
    cycle: cycle?.slug ?? null,
    cycleLabel: cycle?.label ?? null,
    data: cycle ? structuredClone(list.data) : [],
    recordState: cycle ? 'imported' : 'no-cycle',
    current_page: Number(params.get('page') ?? 1),
    corrections,
    droppedFilters: [...new Set(params.keys())].filter(
      (key) => !known.includes(key),
    ),
  };
}

/** A malformed escape names no record; it must not throw inside a server. */
function decodeSegment(segment) {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

/**
 * The server-rendered proposals list frame: the curated funding groups, their
 * cycles and one cycle's list page. Server rendering reads these before the
 * browser can intercept anything, so the browser runner serves them on request.
 * Returns undefined for every path it does not own.
 */
export function proposalFrameFixtureResponse(url) {
  if (url.pathname === '/funding-groups') return { status: 200, body: groups };
  const cycle = /^\/funding-groups\/([^/]+)\/cycles\/([^/]+)$/.exec(
    url.pathname,
  );
  if (cycle) {
    const [groupSlug, cycleSlug] = cycle.slice(1).map(decodeSegment);
    const group = groups.find((g) => g.slug === groupSlug);
    const record = catalogue.cycles.find(
      (c) => c.groupSlug === group?.slug && c.slug === cycleSlug,
    );
    return record
      ? { status: 200, body: { group, cycle: record } }
      : { status: 404, body: {} };
  }
  if (url.pathname === '/actions-proposals')
    return { status: 200, body: cycleList(url.searchParams) };
  if (url.pathname === '/actions-proposals/freshness')
    return {
      status: 200,
      body: { final: true, stale: false, readAt: '2026-11-19' },
    };
  return undefined;
}
