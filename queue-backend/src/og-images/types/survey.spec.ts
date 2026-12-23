import { describe, expect, it, vi } from 'vitest';
import type { OgNode } from '../kit';
import { ogContentHash } from '../og-hash';
import { OgRenderRunner } from '../og-render';
import { OgRenderer } from '../og-renderer';
import { OgTypeRegistry } from '../og-type';
import { SURVEY_OG_THROTTLE_MS } from '../queue';
import {
  backendSurveyReader,
  parseSurveyOgId,
  renderSurvey,
  SURVEY_OG,
  surveyOg,
  surveyOgId,
  surveyType,
  type SurveyDetailSource,
  type SurveyPresentationSource,
  type SurveyReader,
  type SurveyTallySource,
} from './survey';

const TX = 'ab'.repeat(32);
const ID = surveyOgId(TX, 0);

/** The survey behind the Penpot board "OG — Survey" (#790). */
const detail = (
  overrides: Partial<SurveyDetailSource> = {},
): SurveyDetailSource => ({
  tx_hash: TX,
  survey_index: 0,
  valid: true,
  spec_version: 5,
  status: 'open',
  invalid_reason: null,
  title:
    'Should the next budget cycle reserve funds for Africa-based builders?',
  eligible_roles: [0],
  content_anchor: null,
  questions: [
    {
      question_index: 0,
      type_tag: 1,
      options: ['Yes', 'No', 'Unsure'],
      option_count: 3,
    },
  ],
  ...overrides,
});

type Role = NonNullable<SurveyTallySource['data']>['roles'][number];
const drepRole = (overrides: Partial<Role> = {}): Role => ({
  role: 0,
  answered: 412,
  questions: [
    {
      question_index: 0,
      type_tag: 1,
      answered: 412,
      figures: { option_counts: { '0': 239, '1': 111, '2': 62 } },
    },
  ],
  stake: {
    responded_lovelace: '2140000000000000',
    active_lovelace: '6772000000000000',
    eligible: 1318,
  },
  ...overrides,
});
const tally = (
  roles: Role[] = [drepRole()],
  phase: 'sealed' | 'provisional' | 'final' = 'provisional',
): SurveyTallySource => ({ data: { phase, roles } });

const texts = (node: OgNode): string[] => {
  if (node === null || node === undefined || node === false) return [];
  if (typeof node === 'string' || typeof node === 'number')
    return [String(node)];
  if (Array.isArray(node)) return node.flatMap(texts);
  return texts(node.props.children);
};
const pngSize = (png: Buffer) => ({
  width: png.readUInt32BE(16),
  height: png.readUInt32BE(20),
});

const reader = (
  overrides: Partial<SurveyReader> = {},
  source: {
    detail?: SurveyDetailSource | null;
    tally?: SurveyTallySource;
  } = {},
): SurveyReader => ({
  detail: vi.fn(async () =>
    source.detail === undefined ? detail() : source.detail,
  ),
  tally: vi.fn(async () => source.tally ?? tally()),
  presentation: vi.fn(async () => null),
  live: vi.fn(async () => []),
  progress: vi.fn(async () => null),
  allIds: vi.fn(async () => [ID]),
  ...overrides,
});

describe('survey OG image', () => {
  it('draws the Penpot board text, in order, and renders a 1200×630 PNG', async () => {
    const node = renderSurvey(surveyOg(detail(), tally()));
    expect(texts(node)).toEqual([
      'Survey',
      'Open',
      'Should the next budget cycle reserve funds for Africa-based builders?',
      'Turnout',
      '412 of 1,318 DReps',
      '₳ 2.14B stake behind responses · 31.6% of active stake',
      'Top answers',
      '412 responses',
      'Yes 58%',
      'No 27%',
      'Unsure 15%',
      '1694.io · by 2 Lovelaces',
    ]);
    expect(node).toMatchSnapshot();
    const png = await new OgRenderer().png(node);
    expect(pngSize(png)).toEqual({ width: 1200, height: 630 });
  });

  it('folds options past the top three into Other and labels unnamed options by number', () => {
    const many = drepRole({
      questions: [
        {
          question_index: 0,
          type_tag: 2,
          answered: 10,
          figures: {
            option_counts: { '0': 1, '1': 6, '2': 2, '3': 1, '4': 3, '5': 0 },
          },
        },
      ],
    });
    const data = surveyOg(
      detail({
        questions: [
          { question_index: 0, type_tag: 2, options: null, option_count: 6 },
        ],
      }),
      tally([many]),
    );
    expect(data.split).toEqual({
      responses: 10,
      segments: [
        { label: 'Option 2', percentage: 46.2 },
        { label: 'Option 5', percentage: 23.1 },
        { label: 'Option 3', percentage: 15.4 },
        { label: 'Other', percentage: 15.4 },
      ],
    });
  });

  it('uses the verified off-chain title and option labels when the chain has none', () => {
    const presentation: SurveyPresentationSource = {
      status: 'verified',
      document: {
        title: 'Off-chain title',
        questions: [{ options: ['Agree', 'Disagree', 'Unsure'] }],
      },
    };
    const data = surveyOg(
      detail({
        title: null,
        questions: [
          { question_index: 0, type_tag: 1, options: null, option_count: 3 },
        ],
      }),
      tally(),
      presentation,
    );
    expect(data.title).toBe('Off-chain title');
    expect(data.split?.segments.map((s) => s.label)).toEqual([
      'Agree',
      'Disagree',
      'Unsure',
    ]);
    const mismatch = surveyOg(detail({ title: null }), tally(), {
      ...presentation,
      status: 'mismatch',
    });
    expect(mismatch.title).toBeNull();
  });

  it('shows responses without a bar where no eligible total is published', () => {
    const stakeholders = drepRole({
      role: 3,
      stake: {
        responded_lovelace: '5000000000',
        active_lovelace: null,
        eligible: null,
      },
    });
    const node = renderSurvey(
      surveyOg(detail({ eligible_roles: [3] }), tally([stakeholders])),
    );
    expect(texts(node)).toContain('412 stakeholders');
    expect(texts(node)).toContain('₳ 5K stake behind responses');
    expect(texts(node).join(' ')).not.toContain('of active stake');
  });

  it('prefers DReps for the turnout bar when several roles may answer', () => {
    const pools = drepRole({ role: 1, answered: 900, stake: undefined });
    const data = surveyOg(
      detail({ eligible_roles: [1, 0] }),
      tally([pools, drepRole()]),
    );
    expect(data.turnout).toMatchObject({ role: 0, unit: 'DReps' });
  });

  it('keeps the counts when stake weighting is unavailable', () => {
    const data = surveyOg(detail(), tally([drepRole({ stake: undefined })]));
    expect(data.turnout).toMatchObject({
      responses: 412,
      eligible: null,
      stake: null,
      stakeShare: null,
    });
  });

  it('hides the answer split while answers are sealed', () => {
    const data = surveyOg(
      detail({ status: 'sealed' }),
      tally(undefined, 'sealed'),
    );
    expect(data.split).toBeNull();
    expect(texts(renderSurvey(data))).toContain('Sealed');
  });

  it('hashes only what the image prints: a new response moves it', () => {
    const definition = surveyType(reader());
    const hash = (source: SurveyTallySource) =>
      ogContentHash(definition.hashInput(surveyOg(detail(), source)));
    const base = hash(tally());
    expect(hash(tally())).toBe(base);
    const more = drepRole({ answered: 413 });
    more.questions[0] = {
      ...more.questions[0],
      answered: 413,
      figures: { option_counts: { '0': 240, '1': 111, '2': 62 } },
    };
    expect(hash(tally([more]))).not.toBe(base);
  });

  it('throttles to 15 minutes, sweeps live surveys daily and freezes finished ones', async () => {
    const definition = surveyType(
      reader({
        // Listed twice when it closes while the lists are read.
        live: async () =>
          [0, 1, 1].map((survey_index) => ({ tx_hash: TX, survey_index })),
      }),
    );
    expect(definition.type).toBe(SURVEY_OG);
    expect(definition.cadence.throttleMs).toBe(SURVEY_OG_THROTTLE_MS);
    expect(SURVEY_OG_THROTTLE_MS).toBe(15 * 60_000);
    expect(definition.cadence.sweep?.pattern).toBe('40 3 * * *');
    await expect(definition.cadence.sweep?.ids()).resolves.toEqual([
      `${TX}#0`,
      `${TX}#1`,
    ]);
    const frozen = (
      status: SurveyDetailSource['status'],
      phase: 'sealed' | 'provisional' | 'final',
    ) =>
      definition.cadence.frozen?.(
        surveyOg(detail({ status }), tally(undefined, phase)),
      );
    expect(frozen('open', 'provisional')).toBe(false);
    expect(frozen('sealed', 'sealed')).toBe(false);
    // Closed but not yet final (a sealed reveal or late count) keeps updating.
    expect(frozen('closed', 'provisional')).toBe(false);
    expect(frozen('closed', 'final')).toBe(true);
    expect(frozen('cancelled', 'provisional')).toBe(true);
    // A final render without its stake figures stays open to a later fix.
    const countsOnly = surveyOg(
      detail({ status: 'closed' }),
      tally([drepRole({ stake: undefined })], 'final'),
    );
    expect(definition.cadence.frozen?.(countsOnly)).toBe(false);
    const committee = surveyOg(
      detail({ status: 'closed', eligible_roles: [2] }),
      tally([drepRole({ role: 2, stake: undefined })], 'final'),
    );
    expect(definition.cadence.frozen?.(committee)).toBe(true);
  });

  it('renders the final tally once on close, then the sweep leaves it', async () => {
    const saved: string[] = [];
    let latest: string | null = null;
    const store = {
      latestHash: vi.fn(async () => latest),
      save: vi.fn(async (_t: string, _i: string, hash: string) => {
        saved.push(hash);
        latest = hash;
      }),
    };
    let current = { detail: detail(), tally: tally() };
    const runner = new OgRenderRunner(
      new OgTypeRegistry([
        surveyType(
          reader({
            detail: async () => current.detail,
            tally: async () => current.tally,
          }),
        ),
      ]),
      store,
      { png: vi.fn(async () => Buffer.from('png')) },
      { add: vi.fn() },
    );
    const job = (source: 'event' | 'sweep') => ({
      type: SURVEY_OG,
      id: ID,
      source,
    });
    expect(await runner.render(job('event'))).toMatchObject({ rendered: true });
    current = {
      detail: detail({ status: 'closed' }),
      tally: tally(undefined, 'final'),
    };
    expect(await runner.render(job('event'))).toMatchObject({ rendered: true });
    expect(saved).toHaveLength(2);
    current.tally = tally([drepRole({ answered: 1 })], 'final');
    expect(await runner.render(job('sweep'))).toMatchObject({
      skipped: 'frozen',
    });
    expect(saved).toHaveLength(2);
  });

  it.each([
    ['unknown', null],
    ['invalid', detail({ valid: false })],
    ['unsupported version', detail({ spec_version: 4 })],
    ['invalid status', detail({ status: 'invalid' })],
  ])('keeps the branded card for an %s survey', async (_name, source) => {
    const definition = surveyType(reader({}, { detail: source }));
    await expect(definition.load(ID)).resolves.toBeNull();
  });

  it('refuses ids that are not a survey reference', async () => {
    const source = reader();
    for (const id of ['x', `${TX}#65536`, `${TX}#01`, `${TX.toUpperCase()}#0`])
      await expect(surveyType(source).load(id)).resolves.toBeNull();
    expect(source.detail).not.toHaveBeenCalled();
    expect(parseSurveyOgId(`${TX}#7`)).toEqual({ tx: TX, index: 7 });
  });

  it('reads the wording only when the chain record lacks it', async () => {
    const plain = reader();
    await surveyType(plain).load(ID);
    expect(plain.presentation).not.toHaveBeenCalled();
    const anchored = reader(
      {},
      { detail: detail({ title: null, content_anchor: { url: 'u' } }) },
    );
    await surveyType(anchored).load(ID);
    expect(anchored.presentation).toHaveBeenCalledWith(TX, 0);
  });
});

describe('backend survey reader', () => {
  const respond = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status });
  const base = () => 'http://backend/';

  it('reads the public record and refuses another spelling of the id', async () => {
    const fetcher = vi.fn(async () => respond({ data: detail(), epoch: 600 }));
    const read = backendSurveyReader(base, fetcher);
    await expect(read.detail(TX, 0)).resolves.toMatchObject({ tx_hash: TX });
    expect(fetcher).toHaveBeenCalledWith(
      `http://backend/surveys/${TX}/0`,
      expect.objectContaining({ redirect: 'error' }),
    );
    await expect(read.detail(TX, 1)).resolves.toBeNull();
  });

  it('falls back to counts when the stake-weighted tally is unavailable', async () => {
    const fetcher = vi.fn(async (url: string) =>
      url.endsWith('count=stake')
        ? respond({ message: 'Survey weighting is unavailable' }, 503)
        : respond({ epoch: 600, data: { phase: 'provisional', roles: [] } }),
    );
    const read = backendSurveyReader(base, fetcher);
    await expect(read.tally(TX, 0)).resolves.toEqual({
      data: { phase: 'provisional', roles: [] },
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('pages open and sealed surveys and closed ones awaiting their final tally for the sweep', async () => {
    const other = 'cd'.repeat(32);
    const fetcher = vi.fn(async (url: string) => {
      if (url.includes('status=open') && !url.includes('after='))
        return respond({
          data: [{ tx_hash: TX, survey_index: 0 }],
          next_cursor: 'p2',
        });
      if (url.includes('status=open'))
        return respond({
          data: [{ tx_hash: TX, survey_index: 1 }],
          next_cursor: null,
        });
      return respond({
        data: [{ tx_hash: other, survey_index: 0 }],
        next_cursor: null,
      });
    });
    const read = backendSurveyReader(base, fetcher);
    await expect(surveyType(read).cadence.sweep?.ids()).resolves.toEqual([
      `${TX}#0`,
      `${TX}#1`,
      `${other}#0`,
    ]);
    expect(fetcher).toHaveBeenCalledWith(
      'http://backend/surveys?status=sealed',
      expect.anything(),
    );
    expect(fetcher).toHaveBeenCalledWith(
      'http://backend/surveys?status=closed&final=false',
      expect.anything(),
    );
  });

  it('pages every survey, whatever its status, for the backfill', async () => {
    const other = 'cd'.repeat(32);
    const fetcher = vi.fn(async (url: string) =>
      url.includes('after=')
        ? respond({
            data: [{ tx_hash: other, survey_index: 2 }],
            next_cursor: null,
          })
        : respond({
            data: [{ tx_hash: TX, survey_index: 0 }],
            next_cursor: 'c1',
          }),
    );
    const read = backendSurveyReader(base, fetcher);
    await expect(surveyType(read).backfillIds?.()).resolves.toEqual([
      `${TX}#0`,
      `${other}#2`,
    ]);
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
      'http://backend/surveys',
      'http://backend/surveys?after=c1',
    ]);
  });
});
