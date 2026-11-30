import { TimelineFeed } from '@/components/timeline/TimelineFeed';
import { getPublicTimeline } from '@/services/requests/getPublicTimeline';
import {
  profileTabMetadata,
  type ProfileRouteParams,
} from '@/lib/profileMetadata';

type Props = {
  params: ProfileRouteParams;
  searchParams: Promise<{ category?: string; cursor?: string }>;
};
export function generateMetadata({ params }: Props) {
  return profileTabMetadata(params, 'timeline');
}
export default async function TimelinePage({ params, searchParams }: Props) {
  const [{ drepid }, search] = await Promise.all([params, searchParams]);
  const opening = await getPublicTimeline(
    drepid,
    search.category,
    search.cursor,
  );
  return <TimelineFeed drepId={drepid} opening={opening} />;
}
