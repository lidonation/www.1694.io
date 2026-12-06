'use client';

import { useParams } from 'next/navigation';
import { MboDetailLoading } from '@/components/mbos/MboDetailRecovery';

export default function Loading() {
  const { slug } = useParams<{ slug: string }>();
  return <MboDetailLoading slug={slug} />;
}
