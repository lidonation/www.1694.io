import { Suspense } from 'react';
import { WebpageJsonLd } from '@/components/seo/WebpageJsonLd';
import {
  profileTabGraph,
  type ProfileRouteParams,
} from '@/lib/profileMetadata';
import type { ProfileTab } from '@/lib/profileTabs';
import type { DRepGovActionVote } from '../../../../types/drep-votes';

type Props = {
  params: ProfileRouteParams;
  tab: ProfileTab;
  /** The votes to describe; only the Votes tab has any. */
  votes?: readonly DRepGovActionVote[];
};

async function TabJsonLd({ params, tab, votes }: Props) {
  return <WebpageJsonLd data={await profileTabGraph(params, tab, votes)} />;
}

/** Opening a tab from another one must not wait for the lookup. */
export function ProfileTabJsonLd(props: Props) {
  return (
    <Suspense fallback={null}>
      <TabJsonLd {...props} />
    </Suspense>
  );
}
