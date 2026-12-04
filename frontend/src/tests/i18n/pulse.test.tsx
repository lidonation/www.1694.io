import { afterEach, describe, expect, test } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import { PulseFigures } from '@/components/pulse/PulseFigures';
import { pulseFixtureFigures } from '../fixtures/pulse';
import { catalogLeaves, englishCopies, icuArguments } from './catalogGuards';
import en from '../../../messages/en.json';
import de from '../../../messages/de.json';
import ja from '../../../messages/ja.json';
import sw from '../../../messages/sw.json';
import zh from '../../../messages/zh.json';
import vi from '../../../messages/vi.json';

afterEach(cleanup);

const catalogs = { en, de, ja, sw, zh, vi };
const source = catalogLeaves(en.pulse);

describe.each(Object.entries(catalogs))('Pulse %s', (locale, messages) => {
  const pulse = messages.pulse;
  test('has every Pulse key and the same ICU arguments without English fallback', () => {
    expect(pulse).toBeDefined();
    const translated = catalogLeaves(pulse);
    expect(Object.keys(translated).sort()).toEqual(Object.keys(source).sort());
    for (const [key, value] of Object.entries(source)) {
      expect(translated[key].trim()).not.toBe('');
      expect(icuArguments(translated[key])).toEqual(icuArguments(value));
    }
    if (locale !== 'en') expect(englishCopies(source, translated)).toEqual([]);
  });
  test.each([0, 1, 2, 26])('renders plural messages for %i', (count) => {
    const errors: unknown[] = [];
    const t = createTranslator({
      locale,
      messages,
      onError: (e) => errors.push(e),
    });
    for (const key of [
      'newEvents',
      'waiting',
      'smallDelegations',
      'gap',
      'gapFiltered',
      'toDreps',
      'figuresToDreps',
      'figuresByDreps',
      'showGroup',
    ] as const) {
      const rendered = t(`pulse.${key}`, {
        count,
        first: 591,
        last: 594,
        day: '7 July',
      });
      expect(rendered).not.toContain('{');
      expect(rendered).not.toBe(`pulse.${key}`);
      if (!key.startsWith('gap')) expect(rendered).toContain(String(count));
    }
    const eventWords = {
      en: count === 1 ? '1 event' : `${count} events`,
      de: count === 1 ? '1 Ereignis' : `${count} Ereignisse`,
      sw: count === 1 ? 'Tukio 1' : `Matukio ${count}`,
      ja: `${count}件のイベント`,
      zh: `${count} 个事件`,
      vi: `${count} sự kiện`,
    };
    expect(t('timeline.eventCount', { count })).toBe(
      eventWords[locale as keyof typeof eventWords],
    );
    expect(errors).toEqual([]);
    const expected = {
      en: count === 1 ? '1 new event' : `${count} new events`,
      de: count === 1 ? '1 neues Ereignis' : `${count} neue Ereignisse`,
      sw: count === 1 ? 'Tukio 1 jipya' : `Matukio ${count} mapya`,
      ja: `新着 ${count} 件`,
      zh: `${count} 条新事件`,
      vi: `${count} sự kiện mới`,
    };
    expect(t('pulse.newEvents', { count })).toBe(
      expected[locale as keyof typeof expected],
    );
    const gap = t('pulse.gap', { count, first: 591, last: 594, day: '7 July' });
    expect(gap.includes('594')).toBe(count !== 1);
  });
  test('renders translated figure loading, failure and stale captions', () => {
    const props = {
      loading: true,
      error: false,
      figures: null,
      updatedAt: null,
      stale: false,
      refresh: async () => {},
    };
    const show = (changes: object) =>
      render(
        <NextIntlClientProvider
          locale={locale}
          messages={messages}
          timeZone="UTC"
        >
          <PulseFigures {...props} {...changes} />
        </NextIntlClientProvider>,
      );
    let view = show({});
    expect(
      screen.getByRole('heading', { name: pulse.figuresUnknownHeading }),
    ).toBeVisible();
    expect(screen.getByText(pulse.figuresScope)).toBeVisible();
    view.unmount();
    view = show({ loading: false, error: true });
    expect(screen.getByText(pulse.figuresError)).toBeVisible();
    view.unmount();
    show({ loading: false, figures: pulseFixtureFigures(), stale: true });
    expect(screen.getByText(pulse.figuresAsOf, { exact: false })).toBeVisible();
    for (const label of [
      pulse.figuresVotes,
      pulse.figuresDelegations,
      pulse.figuresNotes,
    ])
      expect(screen.getByRole('heading', { name: label })).toBeVisible();
  });
});
