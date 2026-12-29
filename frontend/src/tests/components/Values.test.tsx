import {
  act,
  fireEvent,
  render,
  screen,
  cleanup,
} from '@testing-library/react';
import type React from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { NextIntlClientProvider, useTranslations } from 'next-intl';
import { renderToString } from 'react-dom/server.node';
import { hydrateRoot } from 'react-dom/client';
import messages from '../../../messages/en.json';
import { Money, moneyValues } from '@/components/formatting/Money';
import { DateValue, TimeOfDay } from '@/components/formatting/Values';
import { setPreference, resetPreferences } from '@/lib/preferences/store';
import { adaValue } from '@/lib/valueFormatters';

const when = '2026-07-08T14:02:00Z';
function Values({ locale = 'en' }: { locale?: string }) {
  return (
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
      <Money value={2960000.123456} />
      <Money value={2960000.123456} context="signing" />
      <DateValue value={when} epoch={640} />
      <TimeOfDay value={when} />
    </NextIntlClientProvider>
  );
}
afterEach(() => {
  cleanup();
  resetPreferences();
  vi.useRealTimers();
});
test('defaults and live preferences preserve exact signing amount and datetime', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-07-11T14:02:00Z'));
  const { container } = render(<Values />);
  expect(screen.getByText('₳ 2,960,000.12')).toBeVisible();
  expect(container.textContent).toContain('₳\u00a02,960,000.123456');
  expect(container.textContent).toContain('July 8, 2026');
  expect(container.textContent).toContain('14:02 UTC');
  expect(container.textContent).toContain('Epoch 640');
  act(() => {
    setPreference('adaAmounts', 'short');
    setPreference('dates', 'relative');
  });
  expect(container.textContent).toContain('₳\u00a02.96M');
  expect(container.textContent).toContain('₳\u00a02,960,000.123456');
  expect(container.textContent).toContain('3 days ago');
  expect(
    container.querySelector('time[datetime="2026-07-08T14:02:00.000Z"]'),
  ).not.toBeNull();
  const trigger = container.querySelector(
    '[aria-label="₳ 2,960,000.123456"]',
  ) as HTMLElement;
  act(() => {
    fireEvent.keyDown(document.body, { key: 'Tab' });
    trigger.focus();
  });
  await act(async () => {
    vi.advanceTimersByTime(1000);
  });
  expect(trigger).toHaveFocus();
  expect(
    document.getElementById(trigger.getAttribute('aria-describedby')!),
  ).toHaveTextContent('₳ 2,960,000.123456');
  expect(
    screen
      .getAllByRole('tooltip', { hidden: true })
      .some((el) => el.textContent === '₳\u00a02,960,000.123456'),
  ).toBe(true);
  act(() => {
    vi.advanceTimersByTime(86400000);
  });
  expect(container.textContent).toContain('4 days ago');
  expect(container.querySelector('[aria-live="off"]')).not.toBeNull();
  expect(container.querySelector('[aria-live="polite"]')).toBeNull();
});
test('active Japanese route locale overrides stored language and uses Intl compact units', () => {
  act(() => {
    setPreference('language', 'en');
    setPreference('adaAmounts', 'short');
  });
  const { container } = render(<Values locale="ja" />);
  expect(container.textContent).toContain(
    adaValue(2960000.123456, 'ja', 'short', 'list'),
  );
  expect(container.textContent).toContain('2026年7月8日');
});
test('default server HTML hydrates then applies stored choices without mismatch', async () => {
  const resolvedOptions = Intl.DateTimeFormat.prototype.resolvedOptions;
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(
    function () {
      return { ...resolvedOptions.call(this), timeZone: 'Asia/Tokyo' };
    },
  );
  localStorage.setItem(
    '1694.preferences',
    JSON.stringify({
      v: 1,
      adaAmounts: 'short',
      dates: 'relative',
      timeOfDay: 'local',
    }),
  );
  const container = document.createElement('div');
  document.body.appendChild(container);
  container.innerHTML = renderToString(<Values />);
  expect(container.textContent).toContain('July 8, 2026');
  expect(container.textContent).not.toContain('₳\u00a02.96M');
  const error = vi.fn();
  let root!: ReturnType<typeof hydrateRoot>;
  await act(async () => {
    root = hydrateRoot(container, <Values />, { onRecoverableError: error });
  });
  expect(container.textContent).toContain('₳\u00a02.96M');
  expect(container.textContent).toContain('23:02 GMT+9');
  expect(error).not.toHaveBeenCalled();
  vi.restoreAllMocks();
  await act(async () => root.unmount());
  container.remove();
});

test('a missing date retains a known epoch, while invalid epochs are not invented', () => {
  const { container, rerender } = render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <DateValue value={null} epoch={640} />
    </NextIntlClientProvider>,
  );
  expect(container).toHaveTextContent('— · Epoch 640');
  expect(container.querySelector('time')).toBeNull();
  rerender(
    <NextIntlClientProvider locale="en" messages={messages}>
      <DateValue value={when} epoch={-1} />
    </NextIntlClientProvider>,
  );
  expect(container).toHaveTextContent('Epoch unavailable');
  expect(container).not.toHaveTextContent('Epoch -1');
});

test('date-only cells omit the epoch when a separate Epoch column carries it', () => {
  const { container } = render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <DateValue value={when} epoch={571} hideEpoch />
    </NextIntlClientProvider>,
  );
  expect(container).toHaveTextContent('July 8, 2026');
  expect(container).not.toHaveTextContent('Epoch 571');
  expect(container.querySelector('time')).toHaveAttribute(
    'dateTime',
    new Date(when).toISOString(),
  );
});

test('a calendar date is exposed without an invented midnight time', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-03T14:02:00Z'));
  const { container } = render(
    <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
      <DateValue hideEpoch value="2026-11-19" />
    </NextIntlClientProvider>,
  );
  expect(container.querySelector('time')).toHaveAttribute(
    'datetime',
    '2026-11-19',
  );
  const exact = screen.getByRole('img');
  expect(exact).toHaveAccessibleName('Thursday, November 19, 2026');
  expect(exact.getAttribute('title')).not.toMatch(/00:00|UTC/);
});

const show = (ui: React.ReactNode, locale = 'en') =>
  render(
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
      {ui}
    </NextIntlClientProvider>,
  ).container;

test.each([
  [<Money key="a" lovelace="100000000000" context="signing" />, '₳ 100,000.00'],
  [<Money key="b" lovelace="168405" context="plain" />, '₳ 0.168405'],
  [<Money key="c" value="791390.75" currency="USDM" />, '791,390.75 USDM'],
  [<Money key="d" value={1234} currency="USD" />, '$1,234'],
  [<Money key="e" value={1234.5} currency="USD" />, '$1,234.50'],
  [<Money key="f" value="12.5" currency={null} />, '12.5'],
  [<Money key="g" lovelace="5000000" sign="+" />, '+₳ 5.00'],
  [<Money key="h" lovelace={null} sign="+" />, '—'],
  [<Money key="i" value={undefined} currency="USDM" />, '—'],
])('Money shows %#', (ui, text) => {
  expect(show(ui).textContent!.replaceAll('\u00a0', ' ')).toBe(text);
});

test('Money has two looks, and only a rounded amount carries its exact value', () => {
  const figure = show(<Money lovelace="1500000" variant="figure" />);
  expect(figure.querySelector('[data-money="figure"]')).toHaveClass(
    'type-title-md',
  );
  expect(figure.querySelector('[tabindex]')).toBeNull();
  const rounded = <Money lovelace="1234567890000" context="headline" />;
  const inline = show(rounded);
  expect(inline.querySelector('[data-money="inline"]')).toHaveClass(
    'font-semibold',
  );
  expect(inline.querySelector('[role="img"]')).toHaveAttribute(
    'aria-label',
    '₳\u00a01,234,567.89',
  );
  expect(
    show(
      <Money lovelace="1234567890000" context="headline" tooltip={false} />,
    ).querySelector('[role="img"]'),
  ).toBeNull();
});

test('moneyValues puts Money inside a translated sentence', () => {
  function Sentence() {
    const t = useTranslations('budgetFigures');
    return (
      <p>
        {t.rich(
          'difference',
          moneyValues({ value: { lovelace: '2000000', context: 'signing' } }),
        )}
      </p>
    );
  }
  const container = show(<Sentence />);
  expect(container.textContent).toBe('The two differ by ₳\u00a02.00.');
  expect(container.querySelector('p [data-money="inline"]')).not.toBeNull();
});
