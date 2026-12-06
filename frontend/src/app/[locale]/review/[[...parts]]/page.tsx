import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ReviewerScreen } from '@/components/entities/ReviewerScreen';
import {
  isReviewId,
  reviewQueues,
  type ReviewQueue,
} from '@/services/requests/reviewer';

export const metadata: Metadata = {
  title: { absolute: 'Review · 1694.io' },
  robots: { index: false, follow: false },
};

export default async function Page({
  params,
}: {
  params: Promise<{ parts?: string[] }>;
}) {
  const { parts = [] } = await params;
  const [queue = 'claims', id] = parts;
  if (
    !(reviewQueues as readonly string[]).includes(queue) ||
    parts.length > 2 ||
    (id &&
      (queue === 'changes' || !isReviewId(queue as 'claims' | 'disputes', id)))
  )
    notFound();
  return <ReviewerScreen queue={queue as ReviewQueue} id={id} />;
}
