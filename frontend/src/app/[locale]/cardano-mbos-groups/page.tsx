import { Suspense } from 'react';
import { MboDirectory } from '@/components/mbos/MboDirectory';
import { getMboGroups } from '@/services/requests/getMboGroups';
import { mboDirectoryPath, mboPageFrame, mboLocation } from '@/lib/mboRoutes';
import { publicOrigin } from '@/lib/publicMetadata';
import { isLocale } from '@/constants/locales';
import { notFound } from 'next/navigation';

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};
export async function generateMetadata({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const query = new URLSearchParams();
  for (const [key, values] of Object.entries(await searchParams)) {
    if (Array.isArray(values))
      for (const value of values) query.append(key, value);
    else if (values !== undefined) query.append(key, values);
  }
  const location = mboLocation(query.toString());
  const filtered = Boolean(
    location.state.q || location.state.kind || location.state.role,
  );
  return {
    ...mboPageFrame().metadata,
    alternates: {
      canonical: `${publicOrigin()}/${locale}${mboDirectoryPath}`,
    },
    robots: {
      index: locale === 'en' && !filtered && Boolean(await getMboGroups()),
      follow: true,
    },
  };
}
async function DirectoryResults() {
  return <MboDirectory groups={await getMboGroups()} />;
}

export default function Page() {
  return (
    <Suspense fallback={<MboDirectory loading />}>
      <DirectoryResults />
    </Suspense>
  );
}
