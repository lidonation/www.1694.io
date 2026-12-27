'use client';

import { useTranslations } from 'next-intl';
import { CopyCode } from '@/components/ui/CopyCode';

export function SignerCommand({ command }: { command: string }) {
  const t = useTranslations('signedMessage');
  const copyText = useTranslations('cardanoSigner');
  return (
    <CopyCode
      code={command}
      label={t('offlineCommand')}
      copyLabel={copyText('copyCommand')}
      copiedLabel={copyText('commandCopied')}
    />
  );
}
