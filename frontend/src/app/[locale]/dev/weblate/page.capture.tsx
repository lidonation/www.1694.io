import { CaptureScenarios } from '@/capture/Scenarios';
export const dynamic = 'force-dynamic';
export default async function CapturePage({
  searchParams,
}: {
  searchParams: Promise<{ scenario?: string }>;
}) {
  const { scenario } = await searchParams;
  return <CaptureScenarios scenario={scenario || 'reference-labels'} />;
}
