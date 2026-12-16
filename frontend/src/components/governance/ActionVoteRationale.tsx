'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Modal } from '@/components/ui/Modal';
import { Link } from '@/components/ui/Link';
import { cx, focusRing } from '@/components/ui/classes';
import { VoteRationale } from './VoteRationale';
import type { GovernanceActionVote } from '@/services/requests/governanceActions.contract';

export function ActionVoteRationale({
  rationale,
  fileUrl,
}: {
  rationale: NonNullable<GovernanceActionVote['rationale']>;
  fileUrl: string;
}) {
  const t = useTranslations('governanceActionVotes');
  const reference = useTranslations('governanceReference');
  const [open, setOpen] = useState(false);
  return (
    <Modal
      open={open}
      onOpenChange={setOpen}
      size="rationale"
      focusTitle
      title={t('rationale')}
      trigger={
        <button
          type="button"
          className={cx(
            'text-action-primary rounded-small underline underline-offset-4',
            focusRing,
          )}
        >
          {t('readRationale')}
        </button>
      }
    >
      {open &&
        (rationale.hash ? (
          <VoteRationale
            anchor={{ url: rationale.url, hash: rationale.hash }}
            fileUrl={fileUrl}
            initiallyExpanded
          />
        ) : (
          <div className="gap-space-3 flex flex-col">
            <p>{reference('rationaleFailed')}</p>
            <Link href={fileUrl} external>
              {reference('openRationaleFile')}
            </Link>
          </div>
        ))}
    </Modal>
  );
}
