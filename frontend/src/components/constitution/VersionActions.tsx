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
  const label = children ?? <code title={id}>{shortIdentifier(id)}</code>;
  return link ? (
    <Link href={link.href} external={link.external}>
      {label}
    </Link>
  ) : (
    label
  );
}

export function CopyDocumentHash({ hash }: { hash: string }) {
  const t = useConstitutionReaderTranslations();
  const [result, setResult] = useState<'copied' | 'copyFailed' | null>(null);
  async function copy() {
    try {
      await navigator.clipboard.writeText(hash);
      setResult('copied');
    } catch {
      setResult('copyFailed');
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-x-2">
      <Button variant="secondary" aria-label={t('copyHash')} onClick={copy}>
        {t('copy')}
      </Button>
      <span role="status">{result ? t(result) : null}</span>
    </div>
  );
}
