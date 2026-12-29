'use client';

import { useRef } from 'react';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/Badge';
import { NetworkLabel } from '@/components/ui/NetworkLabel';
import { Alert } from '@/components/ui/Alert';
import { StatePanel } from '@/components/ui/StatePanel';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';
import { InfoBubble } from '@/components/ui/InfoBubble';
import type { StatusKind } from '@/components/ui/feedback.types';

const kinds: StatusKind[] = ['neutral', 'info', 'success', 'warning', 'danger'];
const noop = () => {};

export function FeedbackGallery() {
  const t = useTranslations('feedback');
  const card = useRef<HTMLDivElement>(null);
  return (
    <div className="gap-space-5 flex min-w-0 flex-col" data-feedback-gallery="">
      <h3 className="type-title-sm">Status and feedback</h3>
      <div className="gap-space-3 flex flex-wrap items-center">
        {kinds.map((kind) => (
          <Badge key={kind} kind={kind}>
            {kind}
          </Badge>
        ))}
        <NetworkLabel network="mainnet" />
        <NetworkLabel network="preview" />
      </div>
      <div className="gap-space-5 grid md:grid-cols-2">
        {(['info', 'warning', 'danger', 'success'] as const).map((kind) => (
          <Alert key={kind} kind={kind} title={`${kind}: chain data`}>
            Figures come from recorded on-chain activity.
          </Alert>
        ))}
      </div>
      <div className="gap-space-5 grid md:grid-cols-3">
        <StatePanel
          title="No DReps found"
          actions={[
            { children: 'Clear filters', onClick: noop, variant: 'secondary' },
          ]}
        >
          Try another name or clear the filters.
        </StatePanel>
        <StatePanel
          title="Could not load"
          actions={[
            { children: 'Retry', onClick: noop },
            { children: 'Go back', onClick: noop, variant: 'secondary' },
          ]}
        >
          Please try again in a moment.
        </StatePanel>
        <StatePanel title="Page not found">
          This page may have moved or no longer exist.
        </StatePanel>
      </div>
      <div className="border-border-subtle bg-surface-raised p-space-5 rounded-medium border md:max-w-90">
        <LoadingPlaceholder label="Loading DReps…">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
          <Skeleton className="h-4 w-1/2" />
        </LoadingPlaceholder>
      </div>
      <div
        ref={card}
        data-info-card=""
        className="border-border-subtle bg-surface-raised gap-space-4 p-space-5 rounded-medium flex min-w-0 flex-col border md:max-w-90"
      >
        <h4 className="type-title-sm gap-space-5 flex items-center justify-between">
          {t('amountsTitle')}
          <InfoBubble
            label={t('aboutAmounts')}
            title={t('amountsTitle')}
            cardRef={card}
          >
            {t('amountsDescription')}
          </InfoBubble>
        </h4>
        <p className="type-body-small text-text-secondary">
          {t('amountsDescription')}
        </p>
        <h4 className="type-title-sm gap-space-5 flex items-center justify-between">
          {t('votesTitle')}
          <InfoBubble
            label={t('aboutVotes')}
            title={t('votesTitle')}
            cardRef={card}
          >
            {t('votesDescription')}
          </InfoBubble>
        </h4>
      </div>
    </div>
  );
}
