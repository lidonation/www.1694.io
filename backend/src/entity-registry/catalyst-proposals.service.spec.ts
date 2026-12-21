import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { HttpService } from '@nestjs/axios';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  completionOf,
  summarise,
  toCatalystProposal,
} from './catalyst-proposals.contract';
import { CatalystProposalsService } from './catalyst-proposals.service';
import { catalystGroupFor, catalystGroups } from './catalyst-groups';
import catalogue from './data/public-record-2026-12-21-v3.json';

const row = (overrides: Record<string, unknown> = {}) => ({
  id: 'p1',
  title: 'Pallas',
  slug: 'pallas-f10',
  status: 'complete',
  funding_status: 'funded',
  amount_requested: 100000,
  amount_received: 100000,
  currency: 'ADA',
  link: 'https://www.catalystexplorer.com/en/proposals/pallas-f10',
  fund: { title: 'Fund 10' },
  campaign: { title: 'F10:  Development &  Infrastructure' },
  ...overrides,
});

function setup(pages: unknown[] | Error) {
  const get = vi.fn((url: string) => {
    if (pages instanceof Error) return throwError(() => pages);
    const page = Number(new URL(url).searchParams.get('page'));
    return of({ data: pages[page - 1] });
  });
  const config = {
    get: () => 'https://ce.test/api',
  } as unknown as ConfigService;
  const service = new CatalystProposalsService(config, {
    get,
  } as unknown as HttpService);
  return { service, get };
}

describe('catalystGroupFor', () => {
  it('links curated entities, including a group under a different slug', () => {
    expect(catalystGroupFor('txpipe')?.slug).toBe('txpipe');
    expect(catalystGroupFor('blink-labs')?.slug).toBe('blinklabs-io');
  });
  it('links only slugs the current public-record catalogue holds', () => {
    const slugs = new Set(catalogue.entities.map((e) => e.slug));
    expect(Object.keys(catalystGroups).filter((s) => !slugs.has(s))).toEqual(
      [],
    );
  });
  it.each(['intersect', '__proto__', 'constructor', 'toString'])(
    'has no group for %s',
    (slug) => expect(catalystGroupFor(slug)).toBeNull(),
  );
});

describe('completionOf', () => {
  it.each([
    ['complete', 'completed'],
    ['in_progress', 'open'],
    ['onboarding', 'open'],
    ['terminated', 'did-not-finish'],
    ['paused', 'did-not-finish'],
    ['unfunded', 'not-started'],
    ['pending', 'not-started'],
    ['canceled', 'not-started'],
    ['withdrawn', 'not-started'],
    [null, 'not-started'],
  ])('maps %s to %s', (status, completion) => {
    expect(completionOf(status)).toBe(completion);
  });
});

describe('toCatalystProposal', () => {
  it('keeps the five fields, completion and the Catalyst Explorer link', () => {
    expect(toCatalystProposal(row())).toEqual({
      id: 'p1',
      title: 'Pallas',
      fund: 'Fund 10',
      campaign: 'F10: Development & Infrastructure',
      fundingStatus: 'funded',
      completion: 'completed',
      paused: false,
      currency: 'ADA',
      amount: 100000,
      paid: null,
      received: 100000,
      url: 'https://www.catalystexplorer.com/en/proposals/pallas-f10',
    });
  });

  it('totals awarded against received for funded proposals only, one currency at a time', () => {
    const proposals = [
      row({ id: 'a', amount_requested: 300000, amount_received: 120000 }),
      row({ id: 'b', status: 'terminated', amount_received: 25000 }),
      row({
        id: 'c',
        currency: 'USD',
        amount_requested: 50000,
        amount_received: null,
      }),
      row({ id: 'd', funding_status: 'not_approved', amount_received: 0 }),
    ].map(toCatalystProposal);
    expect(summarise(proposals).funding).toEqual([
      { currency: 'ADA', awarded: 400000, received: 145000 },
      { currency: 'USD', awarded: 50000, received: 0 },
    ]);
    expect(summarise([]).funding).toEqual([]);
  });

  it('shows what was paid for a proposal that did not finish', () => {
    const p = toCatalystProposal(
      row({ status: 'paused', amount_received: 55200, currency: 'USD' }),
    );
    expect(p).toMatchObject({
      completion: 'did-not-finish',
      paused: true,
      currency: 'USD',
      amount: 100000,
      paid: 55200,
    });
  });

  it('never links anywhere but Catalyst Explorer', () => {
    expect(
      toCatalystProposal(row({ link: 'https://evil.example/x' })).url,
    ).toBe('https://www.catalystexplorer.com/en/proposals/pallas-f10');
  });
});

describe('CatalystProposalsService', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('404s for an entity without a Catalyst group, without calling upstream', async () => {
    const { service, get } = setup([]);
    await expect(service.read('intersect')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(get).not.toHaveBeenCalled();
  });

  it('asks Catalyst Explorer for the group by id and reads every page', async () => {
    const { service, get } = setup([
      {
        data: [row({ id: 'a', fund: { title: 'Fund 9' } })],
        next_page_url: 'https://ce.test/api/proposals?page=2',
        total: 3,
      },
      {
        data: [
          row({
            id: 'b',
            fund: { title: 'Fund 13' },
            status: 'in_progress',
            amount_received: 40000,
          }),
          row({
            id: 'c',
            funding_status: 'over_budget',
            status: 'unfunded',
            fund: { title: 'Fund 13' },
            title: 'Apollo',
          }),
        ],
        next_page_url: null,
        total: 3,
      },
    ]);
    const result = await service.read('blink-labs');
    const first = new URL(get.mock.calls[0][0]);
    expect(first.origin + first.pathname).toBe('https://ce.test/api/proposals');
    expect(first.searchParams.get('groups')).toBe(
      catalystGroupFor('blink-labs')?.id,
    );
    expect(first.searchParams.get('per_page')).toBe('60');
    expect(get).toHaveBeenCalledTimes(2);
    expect(result.group).toEqual({
      slug: 'blinklabs-io',
      url: 'https://www.catalystexplorer.com/en/groups/blinklabs-io/proposals',
    });
    expect(result.proposals.map((p) => p.id)).toEqual(['c', 'b', 'a']);
    expect(result.summary).toEqual({
      total: 3,
      funded: 2,
      notFunded: 1,
      completed: 1,
      open: 1,
      didNotFinish: 0,
      funding: [{ currency: 'ADA', awarded: 200000, received: 140000 }],
    });
  });

  it('serves a repeat read from memory for 15 minutes', async () => {
    const { service, get } = setup([
      { data: [row()], next_page_url: null, total: 1 },
    ]);
    await service.read('txpipe');
    await service.read('txpipe');
    expect(get).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(15 * 60_000 + 1);
    await service.read('txpipe');
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('answers 503 when Catalyst Explorer fails or answers garbage', async () => {
    await expect(
      setup(new Error('down')).service.read('txpipe'),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(
      setup([{ nope: true }]).service.read('txpipe'),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('refuses an answer that ignored the group filter instead of showing other groups', async () => {
    const { service } = setup([
      { data: [row()], next_page_url: 'https://ce.test/next', total: 10766 },
    ]);
    await expect(service.read('txpipe')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('refuses a page without a total, which could hide an ignored group filter', async () => {
    const { service } = setup([{ data: [row()], next_page_url: null }]);
    await expect(service.read('txpipe')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('stops at the page cap instead of following next links forever', async () => {
    const loop = {
      data: [row()],
      next_page_url: 'https://ce.test/next',
      total: 1,
    };
    const { service, get } = setup(Array.from({ length: 20 }, () => loop));
    await service.read('mlabs');
    expect(get).toHaveBeenCalledTimes(5);
  });
});
