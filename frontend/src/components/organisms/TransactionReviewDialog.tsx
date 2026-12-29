'use client';
import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { CONFIGURED_NETWORK } from '@/constants';
import { Modal, type ModalProps } from '../ui/Modal';
import { Badge } from '../ui/Badge';
import { NetworkLabel } from '../ui/NetworkLabel';

export function TransactionReviewDialog({
  title,
  summary,
  children,
  actions,
  onClose,
  dismissible = true,
  finalFocus,
}: {
  title: string;
  summary?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  onClose: () => void;
  dismissible?: boolean;
  finalFocus?: ModalProps['finalFocus'];
}) {
  const t = useTranslations('delegationReview');
  return (
    <Modal
      size="wallet"
      open
      focusTitle
      dismissible={dismissible}
      hideCloseButton={!dismissible}
      finalFocus={finalFocus}
      title={title}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      actions={actions}
    >
      <div className="gap-space-5 pb-space-1 flex flex-col">
        <div className="gap-space-2 flex flex-wrap items-center">
          <Badge kind="info">{t('badge')}</Badge>
          <NetworkLabel network={CONFIGURED_NETWORK} />
        </div>
        {summary}
        {children}
      </div>
    </Modal>
  );
}
