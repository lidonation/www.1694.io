import type { ActivityItem, ActivityPage } from '../../../types/activity';
export const PULSE_FIXTURE_LENGTH = 600;
/** Current epoch of the fixture; each earlier epoch holds a fixed entry count. */
export const PULSE_FIXTURE_EPOCH = 594;
export const PULSE_FIXTURE_EPOCH_SIZE = 60;
export const pulseFixtureCursor = (index: number) =>
  Buffer.from(
    JSON.stringify({
      v: 1,
      scope: 'grouped:all',
      position: {
        time: String(2_000_000 - index),
        kind: 'note',
        id: String(index),
      },
    }),
  ).toString('base64url');
export function pulseFixtureIndex(cursor: string | null) {
  try {
    return Number(
      JSON.parse(Buffer.from(cursor ?? '', 'base64url').toString()).position.id,
    );
  } catch {
    return 0;
  }
}
export function pulseFixtureItem(index: number): ActivityItem {
  return {
    id: String(index),
    kind: 'note',
    time: String(2_000_000 - index),
    cursor: pulseFixtureCursor(index),
    timestamp: new Date(
      Date.UTC(2026, 11, 3, 12) - index * 3600000,
    ).toISOString(),
    epoch: PULSE_FIXTURE_EPOCH - Math.floor(index / PULSE_FIXTURE_EPOCH_SIZE),
    drep: {
      id: 'drep1alice',
      name:
        index % 5
          ? 'Ada Lovelace'
          : 'A DRep with a deliberately long name which wraps without hiding the entry or its time',
    },
    title: `Governance note ${index}`,
    preview:
      'A public update about governance, accountability and the Cardano community. This excerpt is deliberately long enough to show realistic wrapping at mobile and wide sizes.',
  };
}
export function pulseFixturePage(
  start = 0,
  direction = 'older',
  cursor = false,
  live = 0,
): ActivityPage {
  const from =
    direction === 'newer'
      ? Math.max(-live, start - 24)
      : cursor
        ? start + 1
        : start;
  const to =
    direction === 'newer' ? start : Math.min(PULSE_FIXTURE_LENGTH, from + 24);
  const items = Array.from({ length: Math.max(0, to - from) }, (_, i) =>
    pulseFixtureItem(from + i),
  );
  const epochs = [...new Set(items.map((item) => item.epoch!))].map(
    (epoch) => ({
      epoch,
      start: new Date(
        Date.UTC(2026, 10, 30) - (PULSE_FIXTURE_EPOCH - epoch) * 432000000,
      ).toISOString(),
      end: new Date(
        Date.UTC(2026, 11, 5) - (PULSE_FIXTURE_EPOCH - epoch) * 432000000,
      ).toISOString(),
      count:
        PULSE_FIXTURE_EPOCH_SIZE + (epoch === PULSE_FIXTURE_EPOCH ? live : 0),
    }),
  );
  return {
    items,
    nextCursor:
      to < PULSE_FIXTURE_LENGTH ? (items.at(-1)?.cursor ?? null) : null,
    prevCursor: from > -live ? (items[0]?.cursor ?? null) : null,
    headCursor: `head:${live}`,
    count: items.length,
    updatedGroups: [],
    epochs,
    chainEpoch: PULSE_FIXTURE_EPOCH,
    relocated: false,
  };
}

export const pulseFixtureFigures = (epoch = PULSE_FIXTURE_EPOCH, live = 0) => ({
  epoch,
  sourceUpdatedAt: '2026-12-03T12:00:00Z',
  votes: { total: 12 + live, yes: 8 + live, no: 2, abstain: 2 },
  delegations: { count: 20, dreps: 7, lovelace: '4000003047640000' },
  notes: { count: 4, dreps: 4 },
});
