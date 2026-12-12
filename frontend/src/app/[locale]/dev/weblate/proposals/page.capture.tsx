import { ProposalCapture } from '@/capture/Proposals';
export const dynamic = 'force-dynamic';
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    surface?: string;
    outcome?: string;
    operation?: string;
  }>;
}) {
  return <ProposalCapture {...await searchParams} />;
}
