'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { focusRing } from '@/components/ui/classes';

export function SignerCommand({ command }: { command: string }) {
  const t = useTranslations('signedMessage');
  const copyText = useTranslations('cardanoSigner');
  const [feedback, setFeedback] = useState('');
  return (
    <div className="grid min-w-0 gap-2">
      <pre
        translate="no"
        dir="ltr"
        tabIndex={0}
        role="region"
        aria-label={t('offlineCommand')}
        className={`rounded-medium border-border-subtle bg-surface-sunken type-mono-small min-w-0 overflow-x-auto border p-3 ${focusRing}`}
      >
        {command}
      </pre>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="secondary"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(command);
              setFeedback(copyText('commandCopied'));
            } catch {
              setFeedback(copyText('copyFailed'));
            }
          }}
        >
          {copyText('copyCommand')}
        </Button>
        <span role="status" className="type-caption text-text-secondary">
          {feedback}
        </span>
      </div>
    </div>
  );
}
