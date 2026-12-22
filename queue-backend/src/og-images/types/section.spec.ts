import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { OgNode } from '../kit';
import { ogContentHash } from '../og-hash';
import { OgRenderer } from '../og-renderer';
import { checkedOgTypes } from '../og-type';
import { OG_LOCALES } from '../queue';
import { OG_TYPE_DEFINITIONS } from '.';
import {
  backendSectionReader,
  renderLearn,
  renderSection,
  SECTION_OG,
  SECTION_SWEEP_PATTERN,
  sectionOg,
  sectionType,
  type SectionMetrics,
} from './section';

/** The aggregate behind the Penpot boards "OG — Section — Home / Analytics". */
const metrics: SectionMetrics = {
  totalActiveDReps: 1318,
  liveProposals: 14,
  epoch: 611,
  chainEpoch: 611,
  votingPower: { delegatedToDReps: 6_780_000_000 },
  treasury: { balance: 1_620_000_000, withdrawn: 312_000_000, epoch: 611 },
  drepTurnout: { percentage: 68, windowEpochs: 6 },
};
const DAY1 = new Date('2026-12-21T00:10:00Z');
const DAY2 = new Date('2026-12-22T00:10:00Z');

const texts = (node: OgNode): string[] => {
  if (node === null || node === undefined || node === false) return [];
  if (typeof node === 'string' || typeof node === 'number')
    return [String(node)];
  if (Array.isArray(node)) return node.flatMap(texts);
  return texts(node.props.children);
};

describe('section OG type (#801)', () => {
  it('draws the home headline figures', () => {
    const shown = texts(renderSection(sectionOg('home', metrics, DAY1)));
    expect(shown).toEqual(
      expect.arrayContaining([
        'Home',
        'Cardano governance, for everyone',
        'Active DReps',
        '1,318',
        'epoch 611',
        'Open actions',
        '14',
        'voting now',
        'Delegated stake',
        '₳\u00a06.78B',
        'to DReps',
      ]),
    );
  });

  it('draws the analytics headline figures', () => {
    const shown = texts(renderSection(sectionOg('analytics', metrics, DAY1)));
    expect(shown).toEqual(
      expect.arrayContaining([
        'Analytics',
        'Governance analytics, for everyone',
        'Treasury',
        '₳\u00a01.62B',
        'Withdrawn',
        '₳\u00a0312M',
        'DRep participation',
        '68.0%',
        'last 6 epochs',
      ]),
    );
  });

  it('shows a dash for a figure the aggregate could not load', () => {
    const shown = texts(
      renderSection(
        sectionOg(
          'analytics',
          { ...metrics, treasury: null, drepTurnout: { percentage: null } },
          DAY1,
        ),
      ),
    );
    expect(shown.filter((text) => text === '—')).toHaveLength(3);
  });

  it('labels participation with the window the backend reports', () => {
    const shown = texts(
      renderSection(
        sectionOg(
          'analytics',
          { ...metrics, drepTurnout: { percentage: 50, windowEpochs: 10 } },
          DAY1,
        ),
      ),
    );
    expect(shown).toContain('last 10 epochs');
    expect(shown).not.toContain('last 6 epochs');
  });

  it('renders a 1200×630 PNG', async () => {
    const png = await new OgRenderer().png(
      renderSection(sectionOg('home', metrics, DAY1)),
    );
    expect(png.readUInt32BE(16)).toBe(1200);
    expect(png.readUInt32BE(20)).toBe(630);
  });

  it('changes the analytics hash every day, even with the same figures', async () => {
    let now = DAY1;
    const type = sectionType({ metrics: async () => metrics }, () => now);
    const hashOf = async () =>
      ogContentHash(type.hashInput(await type.load('analytics')));
    const first = await hashOf();
    expect(await hashOf()).toBe(first);
    now = DAY2;
    expect(await hashOf()).not.toBe(first);
  });

  it('is swept daily for home and analytics only, and loads nothing else', async () => {
    const metricsRead = vi.fn(async () => metrics);
    const type = sectionType({ metrics: metricsRead }, () => DAY1);
    expect(type.type).toBe(SECTION_OG);
    expect(type.cadence.sweep?.pattern).toBe(SECTION_SWEEP_PATTERN);
    expect(SECTION_SWEEP_PATTERN).toMatch(/^\d+ \d+ \* \* \*$/);
    expect(await type.cadence.sweep?.ids()).toEqual(['home', 'analytics']);
    expect(await type.load('learn')).toBeNull();
    expect(metricsRead).not.toHaveBeenCalled();
    expect(type.cadence.frozen).toBeUndefined();
  });

  it('is registered alongside the shared type names', () => {
    expect(() => checkedOgTypes(OG_TYPE_DEFINITIONS)).not.toThrow();
    expect(OG_TYPE_DEFINITIONS.map((d) => d.type)).toContain(SECTION_OG);
  });

  it.each(OG_LOCALES)(
    'ships the %s learn artwork as drawn today',
    async (locale) => {
      const suffix = locale === 'en' ? '' : `.${locale}`;
      const file = join(
        __dirname,
        `../../../../frontend/public/og/section-learn${suffix}.png`,
      );
      const rendered = await new OgRenderer().png(renderLearn(locale), locale);
      if (process.env.OG_WRITE_LEARN) writeFileSync(file, rendered);
      const png = readFileSync(file);
      expect(png.equals(rendered)).toBe(true);
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
    },
  );

  it('never queues the learn artwork', async () => {
    expect(texts(renderLearn())).toEqual(
      expect.arrayContaining([
        'Learn',
        'Learn Cardano governance',
        'CIP-1694, DReps and the Constitution, explained',
      ]),
    );
    expect(await sectionType().load('learn')).toBeNull();
  });

  it('reads the home metrics aggregate from the backend', async () => {
    const fetcher = vi.fn(
      async () => new Response(JSON.stringify(metrics), { status: 200 }),
    );
    const reader = backendSectionReader(() => 'http://backend:3000/', fetcher);
    expect(await reader.metrics()).toMatchObject({ totalActiveDReps: 1318 });
    expect(fetcher).toHaveBeenCalledWith(
      'http://backend:3000/misc/metrics?scope=home',
      expect.objectContaining({ redirect: 'error' }),
    );
  });

  it('fails the job on a backend error instead of drawing empty figures', async () => {
    const reader = backendSectionReader(
      () => 'http://backend:3000',
      async () => new Response('', { status: 503 }),
    );
    await expect(reader.metrics()).rejects.toThrow('503');
  });
});
