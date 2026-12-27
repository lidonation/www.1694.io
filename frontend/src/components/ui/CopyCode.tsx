'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from './Button';
import { cx, focusRing } from './classes';

type CopyCodeProps = {
  code: string;
  /** Names the box for assistive technology, because it can scroll. */
  label: string;
  copyLabel: string;
  copiedLabel: string;
};

/** Code to paste elsewhere, with a button that copies it. */
export function CopyCode({
  code,
  label,
  copyLabel,
  copiedLabel,
}: CopyCodeProps) {
  const t = useTranslations('cardanoSigner');
  const [feedback, setFeedback] = useState('');
  return (
    <div className="grid min-w-0 gap-2">
      <pre
        translate="no"
        dir="ltr"
        tabIndex={0}
        role="region"
        aria-label={label}
        className={cx(
          'rounded-medium border-border-subtle bg-surface-sunken type-mono-small min-w-0 overflow-x-auto border p-3',
          focusRing,
        )}
      >
        {code}
      </pre>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="secondary"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(code);
              setFeedback(copiedLabel);
            } catch {
              setFeedback(t('copyFailed'));
            }
          }}
        >
          {copyLabel}
        </Button>
        <span role="status" className="type-caption text-text-secondary">
          {feedback}
        </span>
      </div>
    </div>
  );
}
