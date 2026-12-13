'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Field, FieldLabel, FieldDescription } from '@ui-sdk/react/field';
import { Textarea } from '@ui-sdk/react/textarea';
import { Button } from '@/components/ui/Button';
import { inputBase } from '@/components/ui/classes';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import { RATIONALE_DRAFT_MAX } from '@/services/requests/votingCenterBallot';
import { useBallot } from './useBallot';

const PAUSE_MS = 800;

/** A vote's rationale draft, kept with the ballot entry on the server. */
export function BallotRationaleDraft({
  credential,
  action,
}: {
  credential: string;
  action: string;
}) {
  const t = useTranslations('votingCenter');
  const ballot = useBallot(credential);
  const entry = ballot.entries.find((entry) => entry.action === action);
  const stored = entry?.rationaleDraft ?? '';
  const [text, setText] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'saving' | 'failed'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const statusId = useId();
  const value = text ?? stored;
  const latest = useRef(value);
  const tooLong = value.length > RATIONALE_DRAFT_MAX;

  const flush = async () => {
    clearTimeout(timer.current);
    timer.current = undefined;
    const sent = latest.current;
    if (sent === stored || sent.length > RATIONALE_DRAFT_MAX) return;
    setStatus('saving');
    try {
      await ballot.saveRationaleDraft(action, sent);
      setStatus('idle');
      if (latest.current === sent) setText(null);
    } catch {
      setStatus('failed');
    }
  };
  const flushRef = useRef(flush);
  useLayoutEffect(() => {
    latest.current = value;
    flushRef.current = flush;
  });
  useEffect(
    () => () => {
      if (timer.current) void flushRef.current();
    },
    [],
  );

  if (!entry) return null;
  const href = `/voting-center/actions/${canonicalGovernanceActionId(action) ?? ''}/rationale`;
  return (
    <Field className="flex min-w-0 flex-col gap-2">
      <FieldLabel className="type-label">
        {t('ballot.rationaleLabel')}
      </FieldLabel>
      <Textarea
        name={`rationale-${action}`}
        rows={3}
        value={value}
        onValueChange={(next: string) => {
          latest.current = next;
          setText(next);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => void flushRef.current(), PAUSE_MS);
        }}
        onBlur={() => void flush()}
        aria-invalid={tooLong || undefined}
        aria-describedby={statusId}
        className={`${inputBase} rounded-medium h-auto min-h-20 p-3`}
      />
      <FieldDescription
        id={statusId}
        className="type-caption text-text-secondary flex flex-wrap items-center justify-between gap-2"
      >
        <span>
          {t('ballot.rationaleCount', {
            characters: value.length,
            limit: RATIONALE_DRAFT_MAX,
          })}
        </span>
        <Button variant="text" href={href}>
          {t('ballot.rationalePublish')}
        </Button>
      </FieldDescription>
      <div aria-live="polite" className="type-caption">
        {tooLong && (
          <p className="text-status-danger">{t('rationale.tooLong')}</p>
        )}
        {status === 'saving' && <p>{t('ballot.rationaleSaving')}</p>}
        {status === 'failed' && (
          <p role="alert">
            {t('ballot.rationaleSaveFailed')}{' '}
            <Button variant="text" onClick={() => void flush()}>
              {t('failed.retry')}
            </Button>
          </p>
        )}
      </div>
    </Field>
  );
}
