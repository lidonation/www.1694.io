'use client';

import { useTranslations } from 'next-intl';
import { CONFIGURED_NETWORK_ID } from '@/constants';
import { Alert } from '../ui/Alert';
import { IconButton } from '../ui/IconButton';

export function SignedInNotice({
  address,
  onDismiss,
}: {
  address: string;
  onDismiss: () => void;
}) {
  const t = useTranslations('walletSignIn');
  const common = useTranslations('common');
  return (
    <div className="fixed inset-x-4 top-24 z-40 max-w-140 md:start-12 md:end-auto">
      <div className="pe-space-7 relative">
        <Alert kind="success" title={t('signedInTitle')}>
          {t('signedInDescription', {
            address,
            network: t(CONFIGURED_NETWORK_ID === 1 ? 'mainnet' : 'testnet'),
          })}
        </Alert>
        <div className="absolute end-0 top-1">
          <IconButton icon="x" label={common('close')} onClick={onDismiss} />
        </div>
      </div>
    </div>
  );
}
