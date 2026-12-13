import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { blake2bHex } from 'blakejs';
import { describe, expect, test, vi } from 'vitest';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { GatewayGovernanceUnavailable } from '../blockfrost/gateway-governance';
import { ProviderDeferred } from '../blockfrost/request-budget';
import type { MetadataFetcher } from '../drep/metadata-fetcher';
import { GatewaySurveys } from './gateway-surveys';

const tx = (c: string) => c.repeat(64);
const survey = (over: Record<string, unknown> = {}) => ({
  tx_hash: tx('b'),
  survey_index: 0,
  slot: 100,
  tx_index: 0,
  epoch: 5,
  spec_version: 5,
  owner: { kind: 0, hash: 'c'.repeat(56) },
  eligible_roles: [0, 3],
  end_epoch: 9,
  submission_mode: 0,
  content_anchor: null,
  linked_actions: [],
  valid: true,
  invalid_reason: null,
  cancellation: null,
  final: false,
  ...over,
});
const envelope = (data: unknown, next_cursor: string | null = null) => ({
  source: 'dbsync',
  history: 'verified',
  freshness: 'current',
  epoch: 5,
  block_height: 10,
  slot: 500,
  updated_at: '2026-12-12T00:00:00Z',
  data,
  next_cursor,
});

function reader(
  read: (route: string, query: Record<string, unknown>) => unknown,
  fetch: (url: string) => Promise<Buffer> = () => Promise.reject(new Error()),
) {
  const readGatewayGovernance = vi.fn(
    (route: string, query: Record<string, unknown> = {}) =>
      Promise.resolve(read(route, query)),
  );
  return {
    readGatewayGovernance,
    surveys: new GatewaySurveys(
      { readGatewayGovernance } as unknown as BlockfrostService,
      { fetch } as unknown as MetadataFetcher,
    ),
  };
}

const unavailable = {
  status: 503,
  message: 'CIP-179 surveys are unavailable',
};

describe('GatewaySurveys', () => {
  test('every read reaches clients as 503 when the gateway cannot answer', async () => {
    const cause = new GatewayGovernanceUnavailable(
      'surveys',
      503,
      'budget_exhausted',
    );
    const { surveys } = reader(() => {
      throw cause;
    });
    const reads = [
      surveys.owned('c'.repeat(56)),
      surveys.linked([`${tx('a')}#0`]),
      surveys.details([{ txHash: tx('b'), index: 0 }]),
      surveys.responses(0, 'e'.repeat(56), 3),
      surveys.answers(tx('b'), 0, 3),
    ];
    for (const read of reads) {
      const error: unknown = await read.catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ServiceUnavailableException);
      expect(error).toMatchObject({ ...unavailable, cause });
    }
  });

  test('operators see the gateway reason of a failed read, never the route', async () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    const { surveys } = reader(() => {
      throw new GatewayGovernanceUnavailable(
        'surveys/responses',
        503,
        'budget_exhausted',
      );
    });
    await surveys.responses(0, 'e'.repeat(56), 3).catch(() => undefined);
    expect(warn).toHaveBeenCalledWith(
      'CIP-179 survey read failed (status 503: budget_exhausted)',
    );
    warn.mockRestore();
  });

  test('a provider deferral keeps its own 503 and retry time', async () => {
    const deferred = new ProviderDeferred('gateway', 'budget', 123);
    const { surveys } = reader(() => {
      throw deferred;
    });
    await expect(surveys.answers(tx('b'), 0, 3)).rejects.toBe(deferred);
    await expect(surveys.details([{ txHash: tx('b'), index: 0 }])).rejects.toBe(
      deferred,
    );
  });

  test('a programming error escapes as itself, not as unavailability', async () => {
    const bug = new TypeError('boom');
    const { surveys } = reader(() => {
      throw bug;
    });
    await expect(surveys.owned('c'.repeat(56))).rejects.toBe(bug);
    await expect(surveys.details([{ txHash: tx('b'), index: 0 }])).rejects.toBe(
      bug,
    );
  });

  test('walks every page of an owner listing', async () => {
    const { surveys, readGatewayGovernance } = reader((_route, query) =>
      query.after
        ? envelope([survey({ survey_index: 1 })])
        : envelope([survey()], 'next'),
    );
    const { rows, slot } = await surveys.owned('c'.repeat(56));
    expect(rows.map((r) => r.survey_index)).toEqual([0, 1]);
    expect(slot).toBe(500);
    expect(readGatewayGovernance).toHaveBeenCalledWith('surveys', {
      owner: 'c'.repeat(56),
      limit: 100,
    });
  });

  test('a repeated cursor is a gateway failure, never a short list', async () => {
    const { surveys } = reader(() => envelope([survey()], 'same'));
    await expect(surveys.owned('c'.repeat(56))).rejects.toMatchObject(
      unavailable,
    );
  });

  test('reads linked surveys by CIP-129 action id', async () => {
    const { surveys, readGatewayGovernance } = reader(() =>
      envelope([survey()]),
    );
    const linked = await surveys.linked([`${tx('a')}#0`]);
    expect(linked.get(`${tx('a')}#0`)).toHaveLength(1);
    const [, query] = readGatewayGovernance.mock.calls[0];
    expect(query).toMatchObject({
      action: expect.stringMatching(/^gov_action1/),
    });
  });

  test('a survey the gateway does not know is absent; other failures throw', async () => {
    const { surveys } = reader((route) => {
      if (route.endsWith('/1'))
        throw new GatewayGovernanceUnavailable(route, 404);
      return envelope({ ...survey(), questions: [] });
    });
    const details = await surveys.details([
      { txHash: tx('b'), index: 0 },
      { txHash: tx('b'), index: 1 },
    ]);
    expect([...details.keys()]).toEqual([`${tx('b')}#0`]);
    const failing = reader(() => {
      throw new GatewayGovernanceUnavailable('surveys', 503);
    }).surveys;
    await expect(
      failing.details([{ txHash: tx('b'), index: 0 }]),
    ).rejects.toMatchObject(unavailable);
  });

  test('content labels are used only when the document hash matches', async () => {
    const document = Buffer.from(
      JSON.stringify({ questions: [{ options: ['No', 'Yes', 'Abstain'] }] }),
    );
    const hash = blake2bHex(document, undefined, 32);
    const { surveys } = reader(
      () => null,
      () => Promise.resolve(document),
    );
    await expect(
      surveys.contentDocument({ url: 'ipfs://x', hash }),
    ).resolves.toEqual({
      questions: [{ options: ['No', 'Yes', 'Abstain'] }],
    });
    await expect(
      surveys.contentDocument({ url: 'ipfs://x', hash: '0'.repeat(64) }),
    ).resolves.toBeNull();
    const unreachable = reader(() => null).surveys;
    await expect(
      unreachable.contentDocument({ url: 'ipfs://x', hash }),
    ).resolves.toBeNull();
  });

  test('concurrent and recent owner reads share one walk; a failure is not kept', async () => {
    vi.useFakeTimers();
    try {
      let fail = true;
      const { surveys, readGatewayGovernance } = reader(() => {
        if (fail) throw new GatewayGovernanceUnavailable('surveys', 503);
        return envelope([survey()]);
      });
      const owner = 'c'.repeat(56);
      await expect(surveys.owned(owner)).rejects.toMatchObject(unavailable);
      fail = false;
      const [first, second] = await Promise.all([
        surveys.owned(owner),
        surveys.owned(owner),
      ]);
      expect(second).toBe(first);
      expect(readGatewayGovernance).toHaveBeenCalledTimes(2);
      await surveys.owned(owner);
      expect(readGatewayGovernance).toHaveBeenCalledTimes(2);
      vi.advanceTimersByTime(30_001);
      await surveys.owned(owner);
      expect(readGatewayGovernance).toHaveBeenCalledTimes(3);
      await surveys.owned('d'.repeat(56));
      expect(readGatewayGovernance).toHaveBeenCalledTimes(4);
    } finally {
      vi.useRealTimers();
    }
  });

  test('a checked content document is fetched once; a miss is fetched again', async () => {
    const document = Buffer.from(JSON.stringify({ governanceActionId: 'x' }));
    const hash = blake2bHex(document, undefined, 32);
    const fetch = vi.fn(() => Promise.resolve(document));
    const { surveys } = reader(() => null, fetch);
    await surveys.contentDocument({ url: 'ipfs://x', hash });
    await expect(
      surveys.contentDocument({ url: 'ipfs://y', hash }),
    ).resolves.toEqual({ governanceActionId: 'x' });
    expect(fetch).toHaveBeenCalledTimes(1);
    const other = { url: 'ipfs://z', hash: '0'.repeat(64) };
    await surveys.contentDocument(other);
    await surveys.contentDocument(other);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  test('reads a credential’s counted Stakeholder answers', async () => {
    const { surveys, readGatewayGovernance } = reader(() =>
      envelope([
        {
          tx_hash: tx('d'),
          response_index: 0,
          slot: 90,
          tx_index: 1,
          answers: [{ tag: 1, question: 0, option: 1 }],
          counted: true,
          credential: { kind: 0, hash: 'e'.repeat(56) },
          survey: { tx_hash: tx('b'), index: 0 },
        },
      ]),
    );
    const { rows } = await surveys.responses(0, 'e'.repeat(56), 3);
    expect(rows[0].survey).toEqual({ tx_hash: tx('b'), index: 0 });
    expect(readGatewayGovernance).toHaveBeenCalledWith('surveys/responses', {
      credential_kind: 0,
      credential_hash: 'e'.repeat(56),
      role: 3,
      counted: 'true',
      limit: 100,
    });
  });
});
