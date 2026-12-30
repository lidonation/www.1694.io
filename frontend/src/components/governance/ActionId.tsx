'use client';

import { useTranslations } from 'next-intl';
import { IconButton } from '@/components/ui/IconButton';
import { shortenActionId } from '@/lib/governanceReference';
import { useCopyOutcome } from '@/hooks/useCopyOutcome';

/** An ID, the action's unless `copyLabel` names another: shortened for reading, copied whole. */
export function ActionId({
  id,
  displayId,
  copiedMessage,
  copyLabel,
}: {
  id: string;
  displayId?: string;
  copiedMessage?: string;
  copyLabel?: string;
}) {
  const t = useTranslations('governanceReference');
  const state = useTranslations('governanceActionStates');
  const { outcome, copy } = useCopyOutcome();

  let message = outcome ? t(outcome) : '';
  // An ID with its own copy label is not a governance action's.
  if (outcome === 'copied' && (copiedMessage || !copyLabel))
    message = copiedMessage ?? state('copied');
  if (!id) return null;
  return (
    <div className="gap-space-2 flex min-w-0 flex-wrap items-center">
      <span className="type-mono min-w-0 wrap-anywhere" translate="no">
        {displayId ?? shortenActionId(id)}
      </span>
      <IconButton
        icon={outcome === 'copied' ? 'check' : 'copy'}
        label={copyLabel ?? t('copyId')}
        onClick={() => {
          void copy(id);
        }}
      />
      <span
        role="status"
        aria-atomic="true"
        className="type-caption text-text-secondary empty:hidden"
      >
        {message}
      </span>
    </div>
  );
}
