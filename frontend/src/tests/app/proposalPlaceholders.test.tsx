import { render, screen } from '@testing-library/react';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import { expect, test, vi } from 'vitest';
import { locales, type Locale } from '@/constants/locales';
import { expectNoAxeViolations } from '../components/ui/helpers';
import * as actions from '@/app/[locale]/cardano-governance-actions/page';
import * as mbos from '@/app/[locale]/cardano-mbos-groups/page';
import * as entities from '@/app/[locale]/cardano-funded-entities/page';
import en from '../../../messages/en.json';
import de from '../../../messages/de.json';
import ja from '../../../messages/ja.json';
import sw from '../../../messages/sw.json';
import zh from '../../../messages/zh.json';
import viMessages from '../../../messages/vi.json';

let language: Locale = 'en';
const catalogs = { en, de, ja, sw, zh, vi: viMessages };
vi.mock('next-intl/server', () => ({
  getTranslations: async (options?: { locale?: Locale; namespace?: 'shell' }) =>
    createTranslator({
      locale: options?.locale ?? language,
      messages: catalogs[options?.locale ?? language],
      namespace: options?.namespace,
    }),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  usePathname: () => `/${language}/cardano-governance-actions`,
  useRouter: () => ({ prefetch: vi.fn() }),
}));

const pages = [
  { key: 'onChain', page: actions, subject: 'governance actions' },
  { key: 'mbos', page: mbos, subject: 'MBOs and groups' },
  { key: 'entities', page: entities, subject: 'Cardano entities' },
] as const;

for (const locale of locales.variants) {
  test.each(pages)(
    `${locale}: $key is an honest localized placeholder, not a feature shell`,
    async ({ key, page, subject }) => {
      language = locale;
      const metadata = await page.generateMetadata({
        params: Promise.resolve({ locale }),
      });
      expect(metadata.robots).toEqual({ index: false, follow: true });
      expect(metadata.title).toBe(catalogs[locale].shell[key]);
      const { container } = render(
        <NextIntlClientProvider locale={locale} messages={catalogs[locale]}>
          {await page.default()}
        </NextIntlClientProvider>,
      );
      expect(screen.getAllByRole('heading')).toHaveLength(1);
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
        catalogs[locale].shell[key],
      );
      expect(screen.getByText(catalogs[locale].comingLater[key])).toBeVisible();
      expect(
        screen.getByRole('link', { name: catalogs[locale].comingLater.home }),
      ).toHaveAttribute('href', `/${locale}`);
      if (locale === 'en') {
        expect(container.querySelector('p')).toHaveTextContent(subject);
        expect(container.querySelector('p')).toHaveTextContent(
          'being designed',
        );
        await expectNoAxeViolations(container);
      }
    },
  );
}
