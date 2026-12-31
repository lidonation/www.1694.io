import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { canonicalActionId } from 'src/governance/action-id';
import {
  FRESHNESS,
  type PublicApi,
  servePublicApi,
  STAKE,
} from '../../test/helpers/public-api';
import { errorAnswer } from './contract';

const TX = (n: number) => n.toString(16).padStart(64, '0');
const HASH = (n: number) => TX(100 + n);
const SCRIPT = 'ab'.repeat(28);
const ID = (n: number) => canonicalActionId(`${TX(n)}#0`);
const action = (n: number, more: object = {}) => ({
  id: ID(n),
  tx_hash: TX(n),
  cert_index: 0,
  governance_type: 'new_constitution',
  status: 'enacted',
  deposit: '1',
  return_address: STAKE,
  submitted_epoch: 780 + n,
  submitted_at: `2026-12-0${n}T12:00:00Z`,
  expiration: 790 + n,
  ratified_epoch: null as number | null,
  enacted_epoch: null as number | null,
  dropped_epoch: null as number | null,
  expired_epoch: null as number | null,
  anchor_url: null as string | null,
  anchor_hash: null as string | null,
  ...more,
});

describe('the constitution on /v1', () => {
  let api: PublicApi;
  const get = (path: string) => api.get(path);

  beforeEach(async () => {
    const actions = [
      action(3, { status: 'voting_open' }),
      action(2, { ratified_epoch: 790, enacted_epoch: 791 }),
      action(1, { status: 'expired', expired_epoch: 791 }),
    ];
    api = await servePublicApi({
      // Later than the constitution that Preview started with.
      tip: () => ({
        epoch: 800,
        data: {
          network: 'preview',
          epoch_seconds: 86_400,
          epoch_start_time: 1_798_416_000,
        },
      }),
      proposals: () => actions,
      description: (route) => {
        const n = parseInt(route.split('/')[1], 16);
        return {
          governance_description: {
            tag: 'NewConstitution',
            contents: [
              null,
              {
                anchor: { url: `ipfs://constitution-${n}`, dataHash: HASH(n) },
                script: SCRIPT,
              },
            ],
          },
        };
      },
    });
    api.ledger.read.mockResolvedValue({
      anchor: { url: 'ipfs://constitution-2', hash: HASH(2) },
      guardrailsScriptHash: SCRIPT,
    });
    api.db.query.mockResolvedValue([
      {
        text_check: 'match',
        source_host: 'ipfs.example.org',
        fetched_at: '2026-12-20',
        body: Buffer.from(
          `# The Constitution\n\n## Preamble\n\nWe agree.\n\n## Article I Tenets\n\n### Section 1 Rules\n\n1. Pay ${STAKE}\n2. Vote\n\n| Name | Value |\n| --- | --- |\n| Fee | 1 |\n`,
        ),
      },
    ]);
  });

  afterEach(() => api.close());

  it('gives the version in force with its text', async () => {
    const { status, body } = await get('/v1/constitution');
    expect(status).toBe(200);
    expect(body).toEqual({
      data: {
        id: ID(2),
        name: 'Constitution proposed in epoch 782',
        status: 'in-force',
        submitted: { epoch: 782, date: '2026-12-02T12:00:00.000Z' },
        inForceFrom: { epoch: 791, date: '2026-12-19T00:00:00.000Z' },
        inForceUntil: null,
        documentUrl: 'ipfs://constitution-2',
        documentHash: HASH(2),
        guardrailsScriptHash: SCRIPT,
        textState: 'verified',
        title: 'The Constitution',
        sections: [
          {
            id: 'preamble-intro',
            part: 'Preamble',
            partTitle: 'Preamble',
            title: null,
            text: 'We agree.',
          },
          {
            id: 'article-i-section-1',
            part: 'Article I',
            partTitle: 'Article I Tenets',
            title: 'Section 1 Rules',
            text: '1. Pay [stake address removed]\n2. Vote\nName | Value\nFee | 1',
          },
        ],
      },
      freshness: { ...FRESHNESS, epoch: 800 },
    });
  });

  it('lists every version once, newest first', async () => {
    const path = '/v1/constitution/versions?pageSize=3';
    const pages = [await get(`${path}&page=1`), await get(`${path}&page=2`)];
    const versions = pages.flatMap(
      ({ body }) => body.data as { id: string; status: string }[],
    );
    expect(versions.map(({ id, status }) => [id, status])).toEqual([
      [ID(3), 'proposed'],
      [ID(2), 'in-force'],
      [ID(1), 'not-ratified'],
      ['interim', 'replaced'],
    ]);
    expect(versions[3]).toMatchObject({ submitted: null });
    expect(pages[0].body.page).toMatchObject({ totalItems: 4, totalPages: 2 });
  });

  it('gives any version by the ID in the list', async () => {
    const { body } = await get(`/v1/constitution/versions/${ID(1)}`);
    expect(body.data).toMatchObject({ id: ID(1), documentHash: HASH(1) });
    const interim = await get('/v1/constitution/versions/interim');
    expect(interim.body.data).toMatchObject({ id: 'interim' });
    expect((await get(`/v1/constitution/versions/${ID(9)}`)).status).toBe(404);
  });

  it.each([
    ['unavailable', []],
    [
      'mismatch',
      [
        {
          text_check: 'mismatch',
          fetched_at: '2026-12-20',
          body: Buffer.from('# Other\n\nText'),
        },
      ],
    ],
  ])('says when the text is %s', async (state, stored) => {
    api.db.query.mockResolvedValue(stored);
    const { status, body } = await get('/v1/constitution');
    expect(status).toBe(200);
    expect(body.data).toMatchObject({
      textState: state,
      documentHash: HASH(2),
      sections: stored.map(() => expect.objectContaining({ text: 'Text' })),
    });
  });

  const everywhere = [
    '/v1/constitution',
    '/v1/constitution/versions',
    '/v1/constitution/versions/interim',
  ];
  it.each(['proposals', 'description', 'tip'])(
    'answers 503 when %s cannot be read',
    async (read) => {
      api.broken.add(read);
      for (const path of everywhere) {
        const { status, body } = await get(path);
        expect([path, status]).toEqual([path, 503]);
        expect(errorAnswer.parse(body)).toEqual(body);
      }
    },
  );

  it('answers 503 without the ledger, which says what is in force', async () => {
    api.ledger.read.mockResolvedValue(null);
    for (const path of everywhere) expect((await get(path)).status).toBe(503);
  });

  it('answers 503 for the current version while its action is not known yet', async () => {
    api.ledger.read.mockResolvedValue({
      anchor: { url: 'ipfs://new', hash: HASH(9) },
      guardrailsScriptHash: null,
    });
    expect((await get('/v1/constitution')).status).toBe(503);
    const { body } = await get('/v1/constitution/versions');
    expect(body.data).toContainEqual(
      expect.objectContaining({ id: ID(2), status: 'unknown' }),
    );
  });

  it.each([STAKE, '2.4', 'x'])('refuses %s as an ID', async (id) => {
    expect((await get(`/v1/constitution/versions/${id}`)).status).toBe(400);
  });
});
