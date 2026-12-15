import type { Metadata } from 'next';
import { FeedbackUpdates } from '@/components/layout/FeedbackUpdates';

export const metadata: Metadata = {
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default function Page() {
  return <FeedbackUpdates />;
}
