'use client';
import { drepLinkPath } from '@/lib/profileTabs';
import { useTranslations } from 'next-intl';
import {
  ADAHandleChip,
  parseDisplayHandle,
} from '@/components/ui/ADAHandleChip';
import { Link } from '@/components/ui/Link';
import { useVisibleAdaHandle } from '@/hooks/useVisibleAdaHandle';
import {
  automaticTarget,
  shortenVoterId,
  type VoterHistoryRow,
} from './voterPresentation';

const nameLine = 'gap-space-2 flex min-h-[26px] min-w-0 flex-wrap items-center';

export function VoterTarget({ row }: { row: VoterHistoryRow }) {
  const t = useTranslations('voter');
  const automatic = automaticTarget(row.drep_id);
  const id = row.drep_id;
  const { ref, result } = useVisibleAdaHandle(automatic ? null : id);
  if (automatic) return <span>{t(automatic)}</span>;
  if (!id) return <span>{t('unavailable')}</span>;
  const name = row.drep_name?.trim();
  const named = Boolean(name);
  const handle = parseDisplayHandle(result?.handle);
  // The chip sits beside a published name, or stands in for a missing one.
  // The DRep ID stays the link target and is never replaced.
  return (
    <div ref={ref} className="min-w-0 wrap-anywhere">
      <div className={nameLine}>
        {handle && !named && <ADAHandleChip handle={handle} size="label" />}
        <Link
          href={drepLinkPath(id)}
          lang={named ? '' : undefined}
          translate={named ? 'no' : undefined}
          aria-label={named ? name : `${shortenVoterId(id)} (${id})`}
        >
          <span
            className={named ? undefined : 'font-mono'}
            translate="no"
            lang=""
          >
            {named ? name : shortenVoterId(id)}
          </span>
        </Link>
        {handle && named && <ADAHandleChip handle={handle} size="label" />}
      </div>
      {named && (
        <p className="type-caption text-text-secondary mt-space-1 font-mono">
          {shortenVoterId(id)}
        </p>
      )}
    </div>
  );
}
