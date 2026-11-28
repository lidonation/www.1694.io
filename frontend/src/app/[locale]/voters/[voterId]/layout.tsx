import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { VoterFrame } from '@/components/voters/VoterFrame';

export const metadata: Metadata = {
  title: 'Voter',
  robots: { index: false, follow: true },
};

export default async function Layout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ voterId: string }>;
}) {
  const { voterId } = await params;
  return (
    <VoterFrame key={voterId} voterId={voterId}>
      {children}
    </VoterFrame>
  );
}
