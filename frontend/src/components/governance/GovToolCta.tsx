'use client';

import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import type { LinkId, Network } from '@/lib/external/types';
import { externalHandoff } from '@/lib/external/urls';

function voteHandoff(actionId: LinkId, network?: Network) {
  try {
    return externalHandoff('vote', actionId, { network });
  } catch {
    return externalHandoff('govtoolHome', '', { network });
  }
}

/**
 * Voting is something only GovTool can do, so this link does not follow the
 * reader's governance action view.
 */
export function GovToolCta({
  actionId,
  network,
}: {
  actionId: LinkId;
  network?: Network;
}) {
  const t = useTranslations('governanceReference.govtool');
  const handoff = voteHandoff(actionId, network);
  return (
    <aside
      aria-label={t('title')}
      className="border-border-subtle bg-surface-sunken rounded-large flex min-w-0 flex-col gap-4 border p-4"
    >
      <div className="flex min-w-0 items-center gap-2">
        <Image
          src="/img/logos/govtool-logo.png"
          alt=""
          width={28}
          height={28}
          className="size-7 shrink-0 object-contain"
        />
        <p className="type-title-sm min-w-0">{t('title')}</p>
      </div>
      <p className="type-body-small">{t('body')}</p>
      <div className="flex min-w-0 flex-col gap-2">
        <Button variant="secondary" href={handoff.href} external fullWidth>
          {t('action')}
        </Button>
        <p className="type-caption text-text-secondary">
          {t('opens', { host: new URL(handoff.href).host })}
        </p>
      </div>
    </aside>
  );
}
