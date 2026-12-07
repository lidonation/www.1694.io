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
  searchParams: Promise<{ version?: string | string[] }>;
}) {
  const [history, { version }] = await Promise.all([
    getConstitutionHistory(),
    searchParams,
  ]);
  if (!history) return <ConstitutionReader unavailable />;
  const view = constitutionView(
    history,
    typeof version === 'string' ? version : undefined,
  );
  const selected = history.versions.find(({ id }) => id === view.selectedId);
  const result = selected ? await getConstitutionText(selected) : undefined;
  return <ConstitutionReader history={history} view={view} result={result} />;
}
