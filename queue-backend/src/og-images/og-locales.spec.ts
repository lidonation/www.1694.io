import { describe, expect, it, vi } from 'vitest';
import { adaValue, truncate, type OgNode } from './kit';
import { ogContentHash } from './og-hash';
import { OgRenderRunner } from './og-render';
import { isOgMessageKey, OG_MESSAGES, ogText } from './og-text';
import { defineOgType, OgTypeRegistry } from './og-type';
import { OG_LOCALES, ogImagePath, type OgLocale } from './queue';
import {
  renderBudgetProposal,
  renderMirWithdrawal,
} from './types/budget-proposal';
import { renderDRep } from './types/drep';
import { fundedEntityOg, renderFundedEntity } from './types/funded-entity';
import { renderGovernanceAction } from './types/governance-action';
import { renderGovernanceActionWork } from './types/governance-action-work';
import { renderNote } from './types/note';
import { renderSection, sectionOg } from './types/section';
import { renderSurvey } from './types/survey';
import { renderVoter } from './types/voter';

const texts = (node: OgNode): string[] => {
  if (node === null || node === undefined || node === false) return [];
  if (typeof node === 'string' || typeof node === 'number')
    return [String(node)];
  if (Array.isArray(node)) return node.flatMap(texts);
  return texts(node.props.children);
};
const slots = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();

describe('OG messages', () => {
  it.each(OG_LOCALES)('%s has every message with the same values', (locale) => {
    expect(Object.keys(OG_MESSAGES[locale]).sort()).toEqual(
      Object.keys(OG_MESSAGES.en).sort(),
    );
    for (const [key, text] of Object.entries(OG_MESSAGES[locale])) {
      if (!isOgMessageKey(key)) throw new Error(key);
      expect(text.trim(), key).toBe(text);
      expect(text, key).not.toBe('');
      expect(slots(text), key).toEqual(slots(OG_MESSAGES.en[key]));
    }
  });

  it('counts a wide character as two when cutting text', () => {
    expect(truncate('ガバナンス', 10)).toBe('ガバナンス');
    expect(truncate('ガバナンス提案', 10)).toBe('ガバナン…');
    expect(truncate('Governance', 10)).toBe('Governance');
  });
});

/** Every label, status and note a card can print, with short figures. */
function cards(locale: OgLocale) {
  const t = ogText(locale);
  const metrics = {
    totalActiveDReps: 1318,
    liveProposals: 14,
    epoch: 611,
    votingPower: { delegatedToDReps: 6_780_000_000 },
    treasury: { balance: 1_620_000_000, withdrawn: 312_000_000, epoch: 611 },
    drepTurnout: { percentage: 68, windowEpochs: 6 },
  };
  const bars = (['drep', 'spo', 'committee'] as const).map((body) => ({
    body,
    yesPercentage: 61.5,
    threshold: 67,
    passing: false,
    figure: body === 'committee' ? t('vote.seats', { yes: 5, seats: 7 }) : null,
    doesNotVote: body === 'spo',
  }));
  const entity = (kind: string, groups: { slug: string }[]) => ({
    slug: 'x',
    identity: { name: { value: 'Acme' }, kind: { value: kind } },
    alsoOn1694: { groups },
  });
  const payout = { epoch: 508, lovelace: BigInt(180_000_000_000) };
  const kinds = Object.keys(OG_MESSAGES.en)
    .filter((key) => key.startsWith('entity.kind.'))
    .map((key) => key.slice('entity.kind.'.length));
  const statuses = [
    'voting',
    'ratified',
    'enacted',
    'expired',
    'dropped',
  ] as const;
  const types = Object.keys(OG_MESSAGES.en)
    .filter((key) => key.startsWith('action.type.'))
    .map((key) => key.slice('action.type.'.length));
  return [
    ...(['home', 'analytics'] as const).map((id) =>
      renderSection(sectionOg(id, metrics, new Date(0), locale), locale),
    ),
    ...statuses.flatMap((status) => [
      ...types.map((type) =>
        renderGovernanceAction(
          { title: null, type, status, epoch: 612, bars },
          locale,
        ),
      ),
      renderBudgetProposal(
        {
          title: null,
          requestedAda: 12_500_000,
          status,
          withdrawnEpoch: 612,
          bars,
          turnout: { percentage: 71.8, stakeVoted: '₳ 16.9B' },
        },
        locale,
      ),
    ]),
    renderGovernanceActionWork(
      {
        title: null,
        epoch: 634,
        milestones: { paid: 3, paused: 1, total: 9 },
        code: { commits: 968, pullRequests: 412, issues: 1297 },
      },
      locale,
    ),
    ...(['treasury', 'reserves'] as const).flatMap((pot) =>
      (['transfer', 'round', 'presale'] as const).map((name) =>
        renderMirWithdrawal(
          {
            pot,
            name,
            purpose: null,
            epoch: 298,
            paidAda: 318_199_980,
            wallets: 31_422,
          },
          locale,
        ),
      ),
    ),
    ...(
      [
        ['active', 'checkingHistory', 'noRateYet'],
        ['inactive', 'noneYet', 'noClosedActions'],
        ['retired', 'notAvailable', 'sinceRegistration'],
      ] as const
    ).map(([status, value, note]) =>
      renderDRep(
        {
          name: 'Alice',
          shortId: 'drep1abc',
          status,
          votingPower: '₳ 1.2M',
          epoch: 611,
          changes: { joined: 12, left: 3 },
          participation: {
            value: t(`drep.${value}`),
            note: t(`drep.${note}`),
          },
          photo: null,
        },
        locale,
      ),
    ),
    ...kinds.map((kind) =>
      renderFundedEntity(
        fundedEntityOg(entity(kind, []), [payout], 12, null, locale),
        locale,
      ),
    ),
    ...[0, 1, 2].map((shared) =>
      renderFundedEntity(
        fundedEntityOg(
          entity('dao', [{ slug: 'g' }]),
          [],
          shared,
          null,
          locale,
        ),
        locale,
      ),
    ),
    ...(['open', 'sealed', 'closed', 'cancelled'] as const).flatMap((status) =>
      ([0, 1, 2, 3, 4, 'other'] as const).map((unit) =>
        renderSurvey(
          {
            title: null,
            status,
            phase: 'provisional',
            turnout: {
              role: 0,
              unit: t(`survey.unit.${unit}`),
              responses: 1204,
              eligible: unit === 0 || unit === 1 ? 1318 : null,
              stake: '₳ 2.14B',
              stakeShare: 31.6,
            },
            split: {
              responses: 1204,
              segments: [
                { label: t('survey.option', { number: 1 }), percentage: 60 },
                { label: t('survey.other'), percentage: 40 },
              ],
            },
          },
          locale,
        ),
      ),
    ),
    ...(['always_abstain', 'always_no_confidence'] as const).map((kind) =>
      renderVoter(
        {
          shortAddress: 'stake1x',
          kind,
          target: t(`voter.target.${kind}`),
          stake: '₳ 1',
        },
        locale,
      ),
    ),
    renderVoter(
      { shortAddress: 'stake1x', kind: 'drep', target: 'Alice', stake: '₳ 1' },
      locale,
    ),
    renderVoter(
      { shortAddress: 'stake1x', kind: 'none', target: null, stake: '₳ 1' },
      locale,
    ),
    renderNote({ title: 'Hello', author: 'Alice', date: '18.12.26' }, locale),
  ];
}

describe('cards in every language', () => {
  it.each(OG_LOCALES)('%s wording is never cut or left unfilled', (locale) => {
    const shown = [...new Set(cards(locale).flatMap(texts))];
    expect(shown.filter((text) => text.includes('…'))).toEqual([]);
    expect(shown.filter((text) => /\{\w+\}|undefined|NaN/.test(text))).toEqual(
      [],
    );
  });

  it.each(OG_LOCALES.filter((locale) => locale !== 'en'))(
    '%s cards print no English wording',
    (locale) => {
      const shown = new Set(cards(locale).flatMap(texts));
      const english = Object.entries(OG_MESSAGES.en)
        .filter(([key]) => isOgMessageKey(key))
        .filter(([key, text]) => OG_MESSAGES[locale][key as never] !== text)
        .map(([, text]) => text)
        .filter(
          (text) => !Object.values<string>(OG_MESSAGES[locale]).includes(text),
        );
      expect(english.filter((text) => shown.has(text))).toEqual([]);
    },
  );
});

describe('survey stake note', () => {
  it.each(OG_LOCALES)(
    '%s fits with stake as the language prints it',
    (locale) => {
      // 32 characters is what `figureSlot` keeps of a note.
      for (const ada of [999_990, 312_450_000, 16_930_000_000]) {
        const note = ogText(locale)('survey.stakeBehind', {
          stake: adaValue(ada, locale, 'short', 'headline'),
        });
        expect(truncate(note, 32)).toBe(note.replace(/\s+/g, ' '));
      }
    },
  );
});

describe('OG render runner with translations', () => {
  type Model = { title: string; status: string };
  const setup = (status = 'open', english = 'Hello') => {
    const hashes = new Map<string, string>();
    const source = vi.fn(async () => (locale: OgLocale): Model => ({
      title: locale === 'en' ? english : 'Hallo',
      status,
    }));
    const type = defineOgType<Model>({
      type: 'fixture',
      source,
      hashInput: (data) => data,
      cadence: { frozen: (data) => data.status === 'enacted' },
      render: () => null,
    });
    const store = {
      latestHash: async (_t: string, _i: string, locale: OgLocale) =>
        hashes.get(locale) ?? null,
      save: vi.fn(
        async (
          _t: string,
          _i: string,
          hash: string,
          _png: Buffer,
          locale: OgLocale,
        ) => void hashes.set(locale, hash),
      ),
    };
    const renderer = { png: vi.fn(async () => Buffer.from('png')) };
    const runner = new OgRenderRunner(
      new OgTypeRegistry([type]),
      store,
      renderer,
      { add: vi.fn(async () => undefined) },
      ['de', 'ja'],
    );
    return { runner, source, store, renderer, hashes };
  };
  const job = { type: 'fixture', id: 'x' };

  it('reads the object once and stores one image per language', async () => {
    const h = setup();
    expect(await h.runner.render(job)).toMatchObject({
      rendered: true,
      translated: ['de', 'ja'],
    });
    expect(h.source).toHaveBeenCalledTimes(1);
    expect([...h.hashes.keys()]).toEqual(['en', 'de', 'ja']);
    // Two languages with the same model still have their own image.
    expect(new Set(h.hashes.values()).size).toBe(3);
    expect(await h.runner.render(job)).toMatchObject({ skipped: 'unchanged' });
    expect(h.renderer.png).toHaveBeenCalledTimes(3);
  });

  it('adds missing languages to a finished object without redrawing it', async () => {
    const h = setup('enacted');
    h.hashes.set('en', 'a'.repeat(32));
    expect(await h.runner.render({ ...job, source: 'backfill' })).toMatchObject(
      {
        skipped: 'frozen',
        translated: ['de', 'ja'],
      },
    );
    expect(h.hashes.get('en')).toBe('a'.repeat(32));
    h.renderer.png.mockClear();
    await h.runner.render({ ...job, source: 'sweep' });
    expect(h.renderer.png).not.toHaveBeenCalled();
  });

  it('redraws an English image with Japanese text once on backfill', async () => {
    const h = setup('enacted', '東京DRep');
    h.hashes.set('en', ogContentHash({ title: '東京DRep', status: 'enacted' }));
    await h.runner.render({ ...job, source: 'sweep' });
    expect(h.store.save.mock.calls.map((call) => call[4])).not.toContain('en');
    expect(await h.runner.render({ ...job, source: 'backfill' })).toMatchObject(
      { rendered: true },
    );
    expect(await h.runner.render({ ...job, source: 'backfill' })).toMatchObject(
      { skipped: 'unchanged' },
    );
  });

  it('redraws a finished object on backfill when its wording was corrected', async () => {
    const h = setup('enacted');
    h.hashes.set('en', 'a'.repeat(32)).set('de', 'b'.repeat(32));
    h.hashes.set('ja', 'b'.repeat(32));
    await h.runner.render({ ...job, source: 'sweep' });
    expect(h.renderer.png).not.toHaveBeenCalled();
    await h.runner.render({ ...job, source: 'backfill' });
    expect(h.store.save.mock.calls.map((call) => call[4])).toEqual([
      'de',
      'ja',
    ]);
  });
});

it('names the language in translated paths only', () => {
  expect(ogImagePath('survey', 'a#0', 'abc')).toBe('/og/survey/a%230/abc.png');
  expect(ogImagePath('survey', 'a#0', 'abc', 'ja')).toBe(
    '/og/survey/a%230/abc.ja.png',
  );
});
