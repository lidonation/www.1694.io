'use client';

import type { ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';

export function FilterSheet({
  title,
  triggerLabel,
  applyLabel,
  open,
  onOpenChange,
  onApply,
  children,
}: {
  title: string;
  triggerLabel: string;
  applyLabel: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onApply: () => void;
  children: ReactNode;
}) {
  return (
    <Modal
      largeTargets
      title={title}
      open={open}
      onOpenChange={onOpenChange}
      trigger={<Button variant="secondary">{triggerLabel}</Button>}
      actions={
        <Button fullWidth onClick={onApply}>
          {applyLabel}
        </Button>
      }
    >
      {children}
    </Modal>
  );
}
