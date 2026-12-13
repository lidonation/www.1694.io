import { DRepProfileSettings } from '@/components/dreps/DRepProfileSettings';

export const metadata = { robots: { index: false, follow: false } };

export default async function Page({
  params,
}: {
  params: Promise<{ drepid: string }>;
}) {
  const { drepid } = await params;
  return <DRepProfileSettings drepId={drepid} />;
}
