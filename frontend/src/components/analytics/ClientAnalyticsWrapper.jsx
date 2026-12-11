'use client';

import dynamic from 'next/dynamic';

const FathomClientScriptLoader = dynamic(
  () => import('@/components/analytics/AnalyticsLoader'),
  { ssr: false },
);

export default function ClientAnalyticsWrapper() {
  return <FathomClientScriptLoader />;
}
