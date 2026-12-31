import { OfflineCopy } from '@/components/offline/OfflineCopy';
import { ConstitutionComparisonPage } from '@/components/constitution/ConstitutionComparisonPage';
import { getConstitutionComparison } from '@/services/requests/getConstitutionComparison';
import { ConstitutionReader } from '@/components/constitution/ConstitutionReader';
import { constitutionView } from '@/lib/constitutionHistory';
import { constitutionSubject } from '@/lib/constitutionStructuredData';
import { WebpageJsonLd } from '@/components/seo/WebpageJsonLd';
import { pageGraph } from '@/lib/webpageStructuredData';
import { learnTrail } from '@/lib/pageTrails';
import { isLocale } from '@/constants/locales';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { editorialMetadata } from '@/lib/editorialMetadata';
import { getConstitutionHistory } from '@/services/requests/getConstitutionHistory';
import { getConstitutionText } from '@/services/requests/getConstitutionText';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  return editorialMetadata((await params).locale, 'constitution');
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    version?: string | string[];
    from?: string | string[];
    to?: string | string[];
  }>;
}) {
  const [{ locale }, history, { version, from, to }] = await Promise.all([
    params,
    getConstitutionHistory(),
    searchParams,
  ]);
  if (!isLocale(locale)) notFound();
  if (from !== undefined || to !== undefined) {
    const pair = { from: versionId(from), to: versionId(to) };
    const result =
      pair.from && pair.to
        ? await getConstitutionComparison(pair.from, pair.to)
        : undefined;
    return (
      <>
        {history && result && result.state !== 'unavailable' && (
          <OfflineCopy key={`${from}:${to}`} />
        )}
        <ConstitutionComparisonPage
          history={history}
          pair={pair}
          result={result}
        />
      </>
    );
  }
  if (!history) return <ConstitutionReader unavailable />;
  const view = constitutionView(
    history,
    typeof version === 'string' ? version : undefined,
  );
  const selected = history.versions.find(({ id }) => id === view.selectedId);
  const result = selected ? await getConstitutionText(selected) : undefined;
  const t = await getTranslations({ locale });
  return (
    <>
      {/* The comparison, a failed read and a text that is not the one on chain
          share this address but describe nothing. */}
      <WebpageJsonLd
        data={pageGraph({
          locale,
          path: '/learn/cardano-governance-constitution',
          indexable: true,
          name: t('constitution.reader.title'),
          // The text is English in every interface language.
          inLanguage: 'en',
          mainEntity: constitutionSubject(selected, view, result),
          trail: learnTrail(
            t('shell.home'),
            t('cipReader.learn'),
            t('shell.constitution'),
          ),
        })}
      />
      {result?.text && <OfflineCopy key={view.selectedId} />}
      <ConstitutionReader history={history} view={view} result={result} />
    </>
  );
}

function versionId(value: string | string[] | undefined) {
  return typeof value === 'string' && value.trim() && value.length <= 128
    ? value
    : null;
}
