import { describe, expect, test } from 'vitest';
import labels from '../../../../backend/src/treasury-matches/data/early-treasury-purposes-2026-12-31.json';
import record from '../../../../backend/src/treasury-matches/data/mir-withdrawals-2026-12-31.json';
import { MAX_RESULT_CHARACTERS } from '../../../../packages/agent-tools/src/tool';
import { ToolError } from '../../../../packages/agent-tools/src/tool-error';
import { getTool, run, siteUrl } from './runRecorded';

const wallet = `stake1${'q'.repeat(53)}`;

/** The API's answer for the recorded payments (#934), with every label of #923 confirmed. */
const entriesOf = (pot: string) =>
  record.entries
    .filter((entry) => entry.pot === pot)
    .sort((a, b) => b.epoch - a.epoch)
    .map((entry) => {
      const label = labels.entries.find(({ id }) => id === entry.id);
      const transactions = entry.transactions.map(({ hash, time }) => ({
        hash,
        at: time,
      }));
      return {
        id: entry.id,
        epoch: entry.epoch,
        kind: entry.kind,
        test: entry.id === 'mir-reserves-297-round',
        firstPaidAt: transactions[0].at,
        lastPaidAt: transactions[transactions.length - 1].at,
        paid: entry.paid,
        recipients: entry.recipients.count,
        wallets: [{ stakeAddress: wallet, paid: entry.paid }],
        transactions,
        purposeConfirmed: !!label?.purpose,
        purpose: label?.purpose ?? null,
        catalystFunds: label?.catalystFunds ?? [],
        entity: null as { slug: string; name: string } | null,
        sources: label?.sources ?? [],
        sourcesReadOn: label?.sources.length ? label.readAt : null,
      };
    });
const answer = {
  source: { name: 'Cardano gateway', readAt: '2026-12-31T10:00:00.000Z' },
  treasury: {
    paid: '302274674814947',
    payments: 121598,
    entries: entriesOf('treasury'),
  },
  reserves: {
    paid: '913000590686688',
    payments: 54829,
    entries: entriesOf('reserves'),
  },
};
type Answer = typeof answer;
const ask = (input: object = {}, given: unknown = answer) =>
  run('get_early_treasury_payments', input, {
    'analytics/treasury-before-governance': given,
  });
const fits = (result: unknown) =>
  expect(JSON.stringify(result).length).toBeLessThanOrEqual(
    MAX_RESULT_CHARACTERS,
  );

describe('get_early_treasury_payments', () => {
  test('warns in its description, and is read-only', () => {
    const { description, annotations } = getTool('get_early_treasury_payments');
    expect(description).toMatch(/not governance withdrawals/i);
    expect(description).toMatch(/never add/i);
    expect(annotations.readOnly).toBe(true);
  });

  test('gives both totals apart, and the newest treasury entries', async () => {
    const { result, requests } = await ask();
    expect(requests).toEqual([
      { path: 'analytics/treasury-before-governance' },
    ]);
    expect(result).toMatchObject({
      url: `${siteUrl}/analytics/treasury-before-governance`,
      updatedAt: answer.source.readAt,
      treasury: { paidAda: '302274674.814947', payments: 121598 },
      reserves: { paidAda: '913000590.686688', payments: 54829 },
      pot: 'treasury',
      total: 17,
      page: 1,
    });
    const [first] = result?.entries as object[];
    expect(first).toEqual({
      id: 'mir-treasury-495-transfer',
      epoch: 495,
      kind: 'transfer',
      date: answer.treasury.entries[0].firstPaidAt.slice(0, 10),
      paidAda: '102140000',
      payments: 1,
      purpose: 'Project Catalyst Funds 12 and 13 and running costs',
      sources: 4,
    });
    expect(JSON.stringify(result)).not.toContain('1215275265');
  });

  test.each(['treasury', 'reserves'] as const)(
    'every page of the %s fits, and together they have each entry once',
    async (pot) => {
      const ids: string[] = [];
      let pages = 1;
      for (let page = 1; page <= pages; page++) {
        const { result } = await ask({ pot, page });
        fits(result);
        pages = result?.pages as number;
        ids.push(...(result?.entries as { id: string }[]).map(({ id }) => id));
      }
      expect(ids).toEqual(answer[pot].entries.map(({ id }) => id));
    },
  );

  test.each([...answer.treasury.entries, ...answer.reserves.entries])(
    'gives $id with its sources, and no address',
    async (entry) => {
      const { outcome, result } = await ask({ id: entry.id });
      expect(outcome.status).toBe('ok');
      fits(result);
      expect(result).toMatchObject({
        url: `${siteUrl}/cardano-governance-proposals/${entry.id}`,
        entry: {
          id: entry.id,
          payments: entry.recipients,
          transactions: entry.transactions.length,
          purpose: entry.purpose,
          sources: entry.sources.map(({ url }) => ({ url })),
        },
      });
      expect(JSON.stringify(result)).not.toContain(wallet);
    },
  );

  test('marks the test of epoch 297, and says that October 2021 has no confirmed purpose', async () => {
    const { result } = await ask({ pot: 'reserves' });
    expect(result?.entries).toMatchObject([
      { id: 'mir-reserves-298-transfer', purpose: null, sources: 1 },
      { id: 'mir-reserves-297-round', test: true },
      {},
      {},
      {},
    ]);
    const { result: october } = await ask({ id: 'mir-reserves-298-transfer' });
    expect(october?.entry).toMatchObject({
      purpose: null,
      sources: [
        {
          url: 'https://www.adaredemptiontransparency.com/investigative-report.pdf',
          supports: {
            text: expect.stringContaining('Commissioned by Input Output'),
          },
        },
      ],
    });
  });

  test('the longest purposes still fit on a page', async () => {
    const long: Answer = structuredClone(answer);
    for (const entry of long.treasury.entries)
      Object.assign(entry, {
        purpose: '"x'.repeat(200),
        paid: '999999999999999999',
      });
    const { outcome, result } = await ask({}, long);
    expect(outcome.status).toBe('ok');
    fits(result);
  });

  test('tells an unknown entry, a refused one and an outage apart from no payments', async () => {
    expect((await ask({ id: 'mir-treasury-999-round' })).outcome).toEqual({
      status: 'not_found',
    });
    const refused = await ask({ id: wallet });
    expect(refused.requests).toEqual([]);
    expect(refused.outcome).toMatchObject({
      error: { code: 'invalid_input' },
    });
    expect((await ask({}, new ToolError('unavailable', 30))).outcome).toEqual(
      expect.objectContaining({ status: 'error' }),
    );
    const none = { paid: '0', payments: 0, entries: [] };
    const { result } = await ask(
      {},
      { ...answer, treasury: none, reserves: none },
    );
    expect(result).toMatchObject({
      treasury: { paidAda: '0', payments: 0 },
      total: 0,
      entries: [],
    });
  });
});
