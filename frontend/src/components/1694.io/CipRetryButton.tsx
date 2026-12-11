'use client';

import { useRouter } from '@/navigation';
import { Button } from '@/components/ui/Button';

export function CipRetryButton({ label }: { label: string }) {
  const router = useRouter();
  return <Button onClick={() => router.refresh()}>{label}</Button>;
}
