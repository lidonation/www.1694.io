'use client';

import { useState, type ReactNode } from 'react';
import { useConstitutionReaderTranslations } from '@/lib/constitutionReaderMessages';
import { Button } from '@/components/ui/Button';
import { Link } from '@/components/ui/Link';
import { useExternalLinks } from '@/hooks/useExternalLinks';

import { shortIdentifier } from '@/lib/constitutionReader';

export function GovernanceActionLink({
  id,
  children,
}: {
  id: string;
  children?: ReactNode;
}) {
  const [link] = useExternalLinks().governance(id, { single: true });
  const label = children ?? (
    <code lang="en" title={id}>
      {shortIdentifier(id)}
    </code>
  );
  return link ? (
    <Link href={link.href} external={link.external}>
      {label}
    </Link>
  ) : (
    label
  );
}

export function CopyHash({
  hash,
  label,
  failedLabel,
}: {
  hash: string;
  label: string;
  failedLabel: string;
}) {
  const t = useConstitutionReaderTranslations();
  const [result, setResult] = useState<'copied' | 'failed' | null>(null);
  async function copy() {
    try {
      await navigator.clipboard.writeText(hash);
      setResult('copied');
    } catch {
      setResult('failed');
    }
  }
  return (
    <div className="gap-x-space-2 flex flex-wrap items-center">
      <Button variant="secondary" aria-label={label} onClick={copy}>
        {t('copy')}
      </Button>
      <span role="status">
        {result === 'copied' ? t('copied') : result ? failedLabel : null}
      </span>
    </div>
  );
}
