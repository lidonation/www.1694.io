import { ConstitutionComparisonPage } from '@/components/constitution/ConstitutionComparisonPage';
import { getConstitutionComparison } from '@/services/requests/getConstitutionComparison';
import { ConstitutionReader } from '@/components/constitution/ConstitutionReader';
import { constitutionView } from '@/lib/constitutionHistory';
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
  searchParams,
}: {
  searchParams: Promise<{
    version?: string | string[];
    from?: string | string[];
    to?: string | string[];
  }>;
}) {
  const [history, { version, from, to }] = await Promise.all([
    getConstitutionHistory(),
    searchParams,
  ]);
  if (from !== undefined || to !== undefined) {
    const pair = { from: versionId(from), to: versionId(to) };
    const result =
      pair.from && pair.to
        ? await getConstitutionComparison(pair.from, pair.to)
        : undefined;
    return (
      <ConstitutionComparisonPage
        history={history}
        pair={pair}
        result={result}
      />
    );
  }
  if (!history) return <ConstitutionReader unavailable />;
  const view = constitutionView(
    history,
    typeof version === 'string' ? version : undefined,
  );
  const selected = history.versions.find(({ id }) => id === view.selectedId);
  const result = selected ? await getConstitutionText(selected) : undefined;
  return <ConstitutionReader history={history} view={view} result={result} />;
}

function versionId(value: string | string[] | undefined) {
  return typeof value === 'string' && value.trim() && value.length <= 128
    ? value
    : null;
}
