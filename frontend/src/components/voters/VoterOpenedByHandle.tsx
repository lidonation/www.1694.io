'use client';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Alert } from '@/components/ui/Alert';
import { urls } from '@/constants/urls';
import { adaHandlesEnabled } from '@/lib/adaHandleSwitch';
import {
  fetchHandleResolution,
  openedHandleParam,
  voterHandleName,
} from '@/lib/voterHandle';
import { isScriptStakeAddress } from './voterPresentation';

async function currentHolder(name: string): Promise<string | null> {
  const response = await fetchHandleResolution(urls.baseServerUrl, name);
  if (!response.ok) return null;
  const body = (await response.json()) as { holder?: unknown };
  return typeof body.holder === 'string' ? body.holder : null;
}

/**
 * The notice after `/voters/$name` redirected here. The query parameter alone
 * proves nothing, so the notice appears only once the handle is confirmed to
 * be held by this address right now. A script holder gets the warning instead.
 */
export function VoterOpenedByHandle({ address }: { address: string }) {
  const t = useTranslations('voter');
  const raw = useSearchParams()?.get(openedHandleParam);
  const name = raw && adaHandlesEnabled() ? voterHandleName(`$${raw}`) : null;
  const [checked, setChecked] = useState<{
    name: string;
    holder: string | null;
  } | null>(null);
  useEffect(() => {
    if (!name) return;
    let live = true;
    currentHolder(name)
      .catch(() => null)
      .then((holder) => {
        if (live) setChecked({ name, holder });
      });
    return () => {
      live = false;
    };
  }, [name]);
  const holder = checked?.name === name ? checked.holder : null;
  if (!name || holder !== address) return null;
  const handle = `$${name}`;
  return isScriptStakeAddress(address) ? (
    <Alert kind="warning" title={t('handleScriptTitle')}>
      {t('handleScriptHolder', { handle })}
    </Alert>
  ) : (
    <Alert kind="info" title={t('handleOpenedTitle')}>
      {t('handleOpened', { handle })}
    </Alert>
  );
}
