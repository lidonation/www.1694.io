'use client';
import { drepLinkPath } from '@/lib/profileTabs';
import { useTranslations } from 'next-intl';
import { Link } from '@/components/ui/Link';
import {
  automaticTarget,
  shortenVoterId,
  type VoterHistoryRow,
} from './voterPresentation';

export function VoterTarget({ row }: { row: VoterHistoryRow }) {
  const t = useTranslations('voter');
  const automatic = automaticTarget(row.drep_id);
  if (automatic) return <span>{t(automatic)}</span>;
  const id = row.drep_id;
  if (!id) return <span>{t('unavailable')}</span>;
  const name = row.drep_name?.trim();
  const named = Boolean(name);
  return (
    <div className="min-w-0 wrap-anywhere">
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
      {named && (
        <p className="type-caption text-text-secondary mt-1 font-mono">
          {shortenVoterId(id)}
        </p>
      )}
    </div>
  );
}
