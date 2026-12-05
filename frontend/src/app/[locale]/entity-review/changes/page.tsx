import type { Metadata } from 'next';
import { EntityDetailQueue } from '@/components/entities/EntityDetailQueue';

// Reached by address only: never linked from the header, footer or menus.
export const metadata: Metadata = {
  title: { absolute: 'Changes waiting · Cardano Entities · 1694.io' },
  robots: { index: false, follow: false },
};

export default function Page() {
  return <EntityDetailQueue />;
}
