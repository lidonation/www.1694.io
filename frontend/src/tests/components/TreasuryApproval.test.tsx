import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { expect, test, vi } from 'vitest';
import CipReader from '@/components/1694.io/CipReader';
import { TreasuryApproval } from '@/components/learn/TreasuryApproval';
import { locales } from '@/constants/locales';
import { getLocaleMessages } from '@/i18n/messages';
import type english from '../../../messages/en.json';
import { expectNoAxeViolations } from './ui/helpers';

vi.mock('@/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/navigation')>()),
  useRouter: () => ({ refresh: vi.fn() }),
}));

test.each(locales.variants)(
  'Learn explains both approvals in %s and links to the early payments, also without the CIP',
  async (locale) => {
    const messages = (await getLocaleMessages(locale)) as typeof english;
    const { title, beforeTitle, afterTitle } = messages.learn.treasury;
    const { container } = render(
      <NextIntlClientProvider locale={locale} messages={messages}>
        <CipReader state={{ kind: 'error' }} treasury={<TreasuryApproval />} />
      </NextIntlClientProvider>,
    );
    const section = screen.getByRole('region', { name: title });
    expect(
      within(section)
        .getAllByRole('heading')
        .map(({ textContent }) => textContent),
    ).toEqual([title, beforeTitle, afterTitle]);
    expect(section).toHaveTextContent('Move Instantaneous Rewards');
    expect(
      within(section).getByRole('link', { name: messages.earlyTreasury.title }),
    ).toHaveAttribute(
      'href',
      `/${locale}/analytics/treasury-before-governance`,
    );
    const contents = screen.getByRole('link', { name: title });
    expect(
      container.querySelector(contents.getAttribute('href')!),
    ).toHaveTextContent(title);
    await expectNoAxeViolations(container);
  },
);
