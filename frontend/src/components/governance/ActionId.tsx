'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { IconButton } from '@/components/ui/IconButton';
import { shortenActionId } from '@/lib/governanceReference';
import { handleCopyText } from '@/lib/utils';
import { useActionPageStatesCopy } from './useActionPageStatesCopy';

/** The action's ID: shortened for reading, copied whole. */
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
  const { t: state, lang: stateLang } = useActionPageStatesCopy();
  const [outcome, setOutcome] = useState<'copied' | 'copyFailed' | null>(null);
  const scope = useRef({
    mounted: true,
    timer: undefined as ReturnType<typeof setTimeout> | undefined,
  });

  useEffect(() => {
    const current = scope.current;
    current.mounted = true;
    return () => {
      current.mounted = false;
      clearTimeout(current.timer);
    };
  }, []);

  const report = (next: 'copied' | 'copyFailed') => {
    const current = scope.current;
    if (!current.mounted) return;
    setOutcome(next);
    clearTimeout(current.timer);
    current.timer = setTimeout(() => setOutcome(null), 4000);
  };

  let message = outcome ? t(outcome) : '';
  if (outcome === 'copied') message = copiedMessage ?? state('copied');
  if (!id) return null;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <span className="type-mono min-w-0 wrap-anywhere" translate="no">
        {displayId ?? shortenActionId(id)}
      </span>
      <IconButton
        icon={outcome === 'copied' ? 'check' : 'copy'}
        label={copyLabel ?? t('copyId')}
        onClick={() =>
          handleCopyText(
            id,
            () => report('copied'),
            () => report('copyFailed'),
          )
        }
      />
      <span
        lang={outcome === 'copied' && !copiedMessage ? stateLang : undefined}
        role="status"
        aria-atomic="true"
        className="type-caption text-text-secondary empty:hidden"
      >
        {message}
      </span>
    </div>
  );
}
