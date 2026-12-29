'use client';

import { useTranslations } from 'next-intl';
import type { GovernanceSession, SessionPool } from '@/auth/governanceSession';

/** A pool by its ticker, else its name, else its ID. */
const poolLabel = (pool: SessionPool) => pool.ticker ?? pool.name ?? pool.id;

/**
 * Who sees a delegator's signal: their DRep, and their pool when the wallet is
 * staked with one (spec 25, section 7.5).
 */
export function SignalAudience({ session }: { session: GovernanceSession }) {
  const t = useTranslations('votingCenter.signal');
  if (session.role !== 'delegator' || !session.delegatedTo) return null;
  const drep = session.drepName ?? session.delegatedTo;
  const pool = session.pool ? poolLabel(session.pool) : null;
  return (
    <div className="gap-space-1 grid">
      <p className="type-body-strong break-words">
        {pool ? t('shownToBoth', { drep, pool }) : t('shownToDrep', { drep })}
      </p>
      <p className="type-body-small text-text-secondary">
        {t(pool ? 'countsBoth' : 'countsDrep')}
      </p>
    </div>
  );
}

/** Added to the "note for your DRep only" option: the pool sees the answer, not the note. */
export function PrivateNotePoolLine({ pool }: { pool?: SessionPool | null }) {
  const t = useTranslations('votingCenter.signal');
  return pool ? <>{t('privateNotePool', { pool: poolLabel(pool) })}</> : null;
}
