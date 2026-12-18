'use client';

import { useTranslations } from 'next-intl';
import {
  ADAHandleChip,
  parseDisplayHandle,
} from '@/components/ui/ADAHandleChip';
import { useVisibleAdaHandle } from '@/hooks/useVisibleAdaHandle';

// The handle only decorates the label. The address below it stays the identity.
export function AccountAddressLabel({ address }: { address: string }) {
  const t = useTranslations('walletMenu');
  const { ref, result } = useVisibleAdaHandle(address);
  const handle = parseDisplayHandle(result?.handle);
  return (
    <div
      ref={ref}
      className="gap-space-2 flex min-h-[26px] min-w-0 items-center"
    >
      <span className="type-body-small text-text-secondary shrink-0">
        {t('address')}
      </span>
      {handle && <ADAHandleChip handle={handle} size="label" />}
    </div>
  );
}
