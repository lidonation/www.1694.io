'use client';

import { useEffect, useRef, useState } from 'react';
import { OwnershipBand } from '@/components/ownership/OwnershipBand';
import { NotDRepErrorModal } from '@/components/organisms/NotDRepErrorModal';
import { Button } from '@/components/ui/Button';
import type { ProfileOwnershipState } from '@/hooks/profileOwnership.types';

const states: ProfileOwnershipState[] = [
  'visitor',
  'checking',
  'not-owner',
  'owner-unclaimed',
  'owner-claimed',
  'unavailable',
];
export function OwnershipGallery() {
  const galleryRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    galleryRef.current?.setAttribute('data-ownership-ready', 'true');
  }, []);
  const [open, setOpen] = useState(false);
  const [retries, setRetries] = useState(0);
  return (
    <div
      ref={galleryRef}
      className="gap-space-5 p-space-4 mx-auto flex max-w-3xl flex-col"
    >
      <h1 className="type-title-lg">Ownership states</h1>
      {states.map((state) => (
        <OwnershipBand
          key={state}
          state={state}
          address={'stake1' + 'a'.repeat(80)}
          drepId="drep_sample"
          onSignIn={() => setOpen(true)}
          onRetry={() => setRetries((n) => n + 1)}
        />
      ))}
      <p data-testid="retries">Retry requests: {retries}</p>
      <Button onClick={() => setOpen(true)}>Open registration step</Button>
      {open && (
        <NotDRepErrorModal
          onConfirm={() => setOpen(false)}
          onCancel={() => setOpen(false)}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}
