import { expect, test } from 'vitest';
import {
  entityBodyOfWorkSchema,
  fromSource,
  nothingOnRecord,
  orderRows,
  ownWeeks,
  repositoryWeeks,
  tableFirstWeek,
  weekStart,
  workByAward,
  workRows,
} from '@/lib/entityBodyOfWork';
import fixture from '../../../cypress/fixtures/entity-body-of-work.json';

const work = entityBodyOfWorkSchema.parse(fixture);
const rows = workRows(work);
const names = (list: typeof rows) =>
  list.map(({ repository, awards }) => repository?.name ?? awards[0].award?.id);

test('orders: funded work, awards without work, other code; commits; latest commit', () => {
  expect(names(orderRows(rows, 'funded'))).toEqual([
    'pragma-org/amaru',
    'kijani/indexer',
    'kijani/school-node',
    'dao-kijani',
    'cat-2',
    'kijani/website',
    'kijani/old-explorer',
    'kijani/new-idea',
  ]);
  expect(names(orderRows(rows, 'commits')).slice(0, 3)).toEqual([
    'pragma-org/amaru',
    'kijani/website',
    'kijani/indexer',
  ]);
  // A repository never read, and an award, have no date and come last.
  expect(names(orderRows(rows, 'latest'))).toEqual([
    'pragma-org/amaru',
    'kijani/indexer',
    'kijani/website',
    'kijani/old-explorer',
    'kijani/school-node',
    'kijani/new-idea',
    'dao-kijani',
    'cat-2',
  ]);
});

test('a source keeps every row that has one of its awards', () => {
  expect(names(fromSource(rows, 'project-catalyst'))).toEqual([
    'kijani/indexer',
    'cat-2',
  ]);
  expect(fromSource(rows)).toHaveLength(rows.length);
});

test('a repository read earlier lines up by date, and its missing weeks are unknown, not empty', () => {
  const firstWeek = tableFirstWeek(work.repositories)!;
  expect(firstWeek).toBe('2025-12-29');
  expect(weekStart(firstWeek, 51)).toBe('2026-12-21');
  const old = work.repositories.find(({ name }) => name.endsWith('explorer'))!;
  const weeks = repositoryWeeks(old, firstWeek);
  // Its year starts eight weeks before the table's, and its one commit was before that.
  expect(weeks.slice(0, 44)).toEqual(
    Array(44).fill({ commits: 0, versions: 0 }),
  );
  expect(weeks.slice(44)).toEqual(Array(8).fill(null));
});

test("a week's figures leave out shared repositories", () => {
  const weeks = ownWeeks(work.repositories, '2025-12-29');
  expect(weeks[50]).toEqual({ commits: 9, versions: 2, repositories: 1 });
  expect(weeks[10]).toEqual({ commits: 0, versions: 0, repositories: 0 });
});

test('a week none of its own repositories was read for is unknown, not empty', () => {
  const own = work.repositories.find(({ name }) => name === 'kijani/website')!;
  const early = {
    ...own,
    activity: { ...own.activity!, firstWeek: '2025-12-22' },
  };
  const shared = work.repositories.find((repository) => repository.shared)!;
  const weeks = ownWeeks([early, shared], '2025-12-29');
  expect(weeks[50]).not.toBeNull();
  expect(weeks[51]).toBeNull();
  // Without a repository of its own there is nothing left to read.
  expect(ownWeeks([shared], '2025-12-29')[51]).toEqual({
    commits: 0,
    versions: 0,
    repositories: 0,
  });
});

test('an award names all its work, but a link to an organisation names none', () => {
  const [treasury, catalyst, alpha] = work.repositories[0].awards.map(
    ({ award }) => award!,
  );
  const workOf = workByAward(work);
  expect(workOf(catalyst)).toEqual([
    {
      id: 'kijani/indexer',
      name: 'kijani/indexer',
      app: false,
      link: 'suggested',
    },
    { id: 'kijani-swap', name: 'Kijani Swap', app: true, link: 'suggested' },
  ]);
  expect(workOf(treasury)).toHaveLength(1);
  expect(workOf(alpha)).toEqual([]);
});

test('nothing on record is only said when no source is missing', () => {
  const nothing = {
    groups: [],
    repositories: [],
    awardsWithoutWork: [],
    apps: [],
    commits: null,
    sources: { funding: [], github: null, leaderboard: null },
  };
  expect(nothingOnRecord(entityBodyOfWorkSchema.parse(nothing))).toBe(true);
  expect(
    nothingOnRecord(
      entityBodyOfWorkSchema.parse({
        ...nothing,
        sources: {
          ...nothing.sources,
          funding: [{ source: 'amaru', availability: 'unavailable' }],
        },
      }),
    ),
  ).toBe(false);
});

test('an address that is not https is refused, so it can never become a link', () => {
  expect(
    entityBodyOfWorkSchema.safeParse({
      ...fixture,
      repositories: [
        { ...fixture.repositories[0], url: 'javascript:alert(1)' },
      ],
    }).success,
  ).toBe(false);
});
