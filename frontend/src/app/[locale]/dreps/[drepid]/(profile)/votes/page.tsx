import { VotesTab } from '@/components/votes/VotesTab';
import { readVotesState } from '@/lib/drepVotes';
import {
  profileTabMetadata,
  type ProfileRouteParams,
} from '@/lib/profileMetadata';
import { getPublicVotes } from '@/services/requests/getPublicVotes';

type Props = {
  params: ProfileRouteParams;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};
export function generateMetadata({ params }: Props) {
  return profileTabMetadata(params, 'votes');
}
export default async function VotesPage({ params, searchParams }: Props) {
  const [{ drepid }, search] = await Promise.all([params, searchParams]);
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(search)) {
    if (value === undefined) continue;
    for (const item of Array.isArray(value) ? value : [value])
      query.append(key, item);
  }
  const opening = await getPublicVotes(drepid, readVotesState(query));
  return <VotesTab drepId={drepid} opening={opening} />;
}
