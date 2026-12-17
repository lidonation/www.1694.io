'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { RadioGroup } from '@/components/ui/RadioGroup';
import type { BallotChoice } from '@/services/requests/votingCenterBallot';
import { useBallot } from './useBallot';

export function BallotChoiceControls({
  credential,
  action,
  rationale,
  previousChoice,
}: {
  credential: string;
  action: string;
  rationale?: BallotChoice['rationale'];
  previousChoice?: BallotChoice['choice'];
}) {
  const t = useTranslations('votingCenter');
  const ballot = useBallot(credential);
  const saved = ballot.entries.find((entry) => entry.action === action);
  const entry = saved?.choice === previousChoice ? undefined : saved;
  const disabled = ballot.isPending || ballot.isError || ballot.saving;
  return (
    <div className="ballot-choice flex min-w-0 flex-col gap-2">
      <RadioGroup
        name={`ballot-${action}`}
        label={t('review.yourChoice')}
        value={entry?.choice ?? previousChoice ?? ''}
        disabled={disabled}
        options={(['yes', 'no', 'abstain'] as const).map((value) => ({
          value,
          label: t(`choice.${value}`),
        }))}
        onValueChange={(choice) =>
          ballot.save({
            action,
            value: {
              choice: choice as BallotChoice['choice'],
              rationale:
                rationale === undefined
                  ? (saved?.rationale ?? null)
                  : rationale,
              includeSurvey: saved?.includeSurvey ?? true,
              inBallot: choice !== previousChoice,
            },
          })
        }
      />
      {entry && !entry.inBallot && (
        <Button
          variant="secondary"
          disabled={disabled}
          onClick={() =>
            ballot.save({ action, value: { ...entry, inBallot: true } })
          }
        >
          {t('ballot.add')}
        </Button>
      )}
      {entry?.inBallot && (
        <p className="type-caption">{t('ballot.inBallot')}</p>
      )}
      {entry?.inBallot && previousChoice && previousChoice !== entry.choice && (
        <p className="type-caption">
          {t('ballot.changesVote', {
            from: t(`choice.${previousChoice}`),
            to: t(`choice.${entry.choice}`),
          })}
        </p>
      )}
      {entry?.inBallot && (
        <Button
          variant="text"
          disabled={disabled}
          onClick={() =>
            ballot.save({ action, value: { ...entry, inBallot: false } })
          }
        >
          {t('ballot.remove')}
        </Button>
      )}
      {ballot.savingHere && <p role="status">{t('ballot.saving')}</p>}
      {ballot.saveError && (
        <p role="alert">
          {t('ballot.saveFailed')}{' '}
          <Button variant="text" onClick={ballot.retrySave}>
            {t('failed.retry')}
          </Button>
        </p>
      )}
    </div>
  );
}
