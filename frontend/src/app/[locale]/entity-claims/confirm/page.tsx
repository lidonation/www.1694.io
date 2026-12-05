import type { Metadata } from 'next';
import { EntityClaimConfirmation } from '@/components/entities/EntityClaimConfirmation';
export const metadata: Metadata = {
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};
export default function Page() {
  return <EntityClaimConfirmation />;
}
