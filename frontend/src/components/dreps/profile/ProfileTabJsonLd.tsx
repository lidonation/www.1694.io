import { Suspense } from 'react';
import { WebpageJsonLd } from '@/components/seo/WebpageJsonLd';
import {
  profileTabGraph,
  type ProfileRouteParams,
} from '@/lib/profileMetadata';
import type { ProfileTab } from '@/lib/profileTabs';

type Props = { params: ProfileRouteParams; tab: ProfileTab };

async function TabJsonLd({ params, tab }: Props) {
  return <WebpageJsonLd data={await profileTabGraph(params, tab)} />;
}

/** Opening a tab from another one must not wait for the lookup. */
export function ProfileTabJsonLd(props: Props) {
  return (
    <Suspense fallback={null}>
      <TabJsonLd {...props} />
    </Suspense>
  );
}
