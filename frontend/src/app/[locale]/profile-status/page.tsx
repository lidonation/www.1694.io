import { ProfileStatus } from '@/components/profiles/ProfileStatus';
export const dynamic = 'force-dynamic';
export const metadata = { robots: { index: false, follow: false } };
export default async function ProfileStatusPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; status?: string }>;
}) {
  const query = await searchParams;
  return (
    <ProfileStatus
      drepId={query.id || ''}
      status={query.status === '404' ? 404 : 503}
    />
  );
}
