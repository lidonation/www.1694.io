import { createTranslator } from 'next-intl';
import { beforeEach, expect, test, vi } from 'vitest';
import type { Locale } from '@/constants/locales';
import { getLocaleMessages } from '@/i18n/messages';
import { OG_FALLBACK_IMAGE } from '@/lib/ogImage';
import * as page from '@/app/[locale]/cardano-governance-surveys/[tx_hash]/[index]/page';
import { getOgImageHash } from '@/services/requests/ogImages';
import { readSurvey, type Survey } from '@/services/requests/surveyDetail';
import type en from '../../../messages/en.json';

vi.mock('@/services/requests/ogImages', () => ({
  getOgImageHash: vi.fn(async () => null),
}));
vi.mock('@/services/requests/surveyDetail', async (original) => ({
  ...(await original<object>()),
  readSurvey: vi.fn(),
}));
vi.mock('next-intl/server', () => ({
  getTranslations: async (options: { locale: Locale; namespace: string }) =>
    createTranslator({
      locale: options.locale,
      messages: (await getLocaleMessages(options.locale)) as typeof en,
      namespace: options.namespace as 'surveyDetail',
    }),
}));

const TX = 'ab'.repeat(32);
const ID = `${TX}#3`;
const HASH = 'f'.repeat(32);
const TITLE =
  'Should the next budget cycle reserve funds for Africa-based builders?';
const survey = {
  tx_hash: TX,
  survey_index: 3,
  spec_version: 5,
  valid: true,
  title: TITLE,
  description: 'Tell us where the next budget should go.',
} as Survey;
const ok = {
  kind: 'ok' as const,
  survey,
  epoch: 600,
  presentation: { status: 'unavailable' as const },
};
const params = (tx = TX, index = '3') => ({
  params: Promise.resolve({ locale: 'en', tx_hash: tx, index }),
});

beforeEach(() => {
  vi.mocked(readSurvey).mockResolvedValue(ok);
  vi.mocked(getOgImageHash).mockResolvedValue(null);
});

test('links the survey OG image by its latest stored hash', async () => {
  vi.mocked(getOgImageHash).mockResolvedValueOnce(HASH);
  const metadata = await page.generateMetadata(params());
  expect(getOgImageHash).toHaveBeenCalledWith('survey', ID, 'en');
  const image = {
    url: `/og/survey/${encodeURIComponent(ID)}/${HASH}.png`,
    width: 1200,
    height: 630,
    alt: TITLE,
  };
  expect(metadata).not.toHaveProperty('robots');
  expect(metadata).toMatchObject({
    title: TITLE,
    description: survey.description,
    alternates: {
      canonical: `https://www.1694.io/en/cardano-governance-surveys/${TX}/3`,
    },
    openGraph: {
      title: TITLE,
      type: 'article',
      url: `https://www.1694.io/en/cardano-governance-surveys/${TX}/3`,
      images: [image],
    },
    twitter: { card: 'summary_large_image', images: [image] },
  });
});

test('uses the branded card until an image is stored', async () => {
  const metadata = await page.generateMetadata(params());
  expect(metadata.openGraph?.images).toEqual([OG_FALLBACK_IMAGE]);
});

test('falls back to the verified off-chain title, then the untitled label', async () => {
  vi.mocked(readSurvey).mockResolvedValueOnce({
    ...ok,
    survey: { ...survey, title: null, description: null },
    presentation: {
      status: 'verified',
      document: { title: 'Off-chain title', questions: [] },
    },
  });
  expect((await page.generateMetadata(params())).title).toBe('Off-chain title');
  vi.mocked(readSurvey).mockResolvedValueOnce({
    ...ok,
    survey: { ...survey, title: null },
  });
  expect((await page.generateMetadata(params())).title).toBe(
    createTranslator({
      locale: 'en',
      messages: (await getLocaleMessages('en')) as typeof en,
      namespace: 'surveyDetail',
    })('untitled'),
  );
});

test('keeps a missing, unavailable or malformed survey out of search, with no object card', async () => {
  vi.mocked(getOgImageHash).mockResolvedValue(HASH);
  vi.mocked(readSurvey).mockResolvedValueOnce({ kind: 'not-found' });
  // Kept out of search too (#879): only these keys, so no canonical address.
  const noRecord = (title: string) => ({
    title,
    robots: { index: false, follow: true },
  });
  expect(await page.generateMetadata(params())).toEqual(
    noRecord('Survey not found'),
  );
  vi.mocked(readSurvey).mockResolvedValueOnce({ kind: 'unavailable' });
  expect(await page.generateMetadata(params())).toEqual(
    noRecord('Survey unavailable'),
  );
  vi.mocked(getOgImageHash).mockClear();
  expect(await page.generateMetadata(params('not-a-hash'))).toEqual(
    noRecord('Survey not found'),
  );
  expect(getOgImageHash).not.toHaveBeenCalled();
});
