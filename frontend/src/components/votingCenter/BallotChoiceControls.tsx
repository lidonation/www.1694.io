'use client';

import { createContext, useContext, useId } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { RadioGroup } from '@/components/ui/RadioGroup';
import type { BallotChoice } from '@/services/requests/votingCenterBallot';
import { useBallot } from './useBallot';
import { Field, FieldLabel } from '@ui-sdk/react/field';
import { Radio, RadioGroup as Segments } from '@ui-sdk/react/radio';
import { CastIcon } from './CastIcon';
import { ballotHasRationale } from '@/lib/votingCenter/readiness';

// Role signing owns retry and blocks preparation until the pending edit succeeds.
export const SigningBallot = createContext<ReturnType<typeof useBallot> | null>(
  null,
);

export function BallotChoiceControls({
  credential,
  action,
  rationale,
  previousChoice,
  segmented = false,
  role = 'drep',
  locked = false,
}: {
  role?: import('@/services/requests/votingCenterBallot').BallotRole;
  locked?: boolean;
  segmented?: boolean;
  credential: string;
  action: string;
  rationale?: BallotChoice['rationale'];
  previousChoice?: BallotChoice['choice'];
}) {
  const t = useTranslations('votingCenter');
  const signing = useContext(SigningBallot);
  const local = useBallot(credential, role);
  const ballot = signing ?? local;
  const saved = ballot.entries.find((entry) => entry.action === action);
  const entry = saved?.choice === previousChoice ? undefined : saved;
  const disabled =
    locked || ballot.isPending || ballot.isError || ballot.saving;
  // A DRep vote needs a rationale to enter the ballot; one already there keeps its place.
  const needsRationale = role === 'drep' && !ballotHasRationale(saved);
  const reasonId = useId();
  const options = (['yes', 'no', 'abstain'] as const).map((value) => ({
    value,
    label: t(`choice.${value}`),
  }));
  const nextRationale =
    rationale === undefined ? (saved?.rationale ?? null) : rationale;
  const props = {
    name: `ballot-${action}`,
    value: entry?.choice ?? previousChoice ?? '',
    disabled,
    onValueChange: (choice: string) =>
      ballot.save({
        action,
        value: {
          choice: choice as BallotChoice['choice'],
          rationale: nextRationale,
          includeSurvey: saved?.includeSurvey ?? true,
          inBallot:
            choice !== previousChoice &&
            (!needsRationale ||
              Boolean(nextRationale) ||
              Boolean(saved?.inBallot)),
        },
      }),
  };
  return (
    <div className="ballot-choice gap-space-2 flex min-w-0 flex-col">
      {segmented ? (
        <Field className="cast-vote-field" disabled={disabled}>
          <FieldLabel>{t('castCard.vote')}</FieldLabel>
          <Segments {...props} className="cast-options">
            {options.map(({ value, label }) => {
              return (
                <label data-slot="label" key={value}>
                  <Radio value={value} className="sr-only" />
                  <CastIcon name={value} width={16} />
                  {label}
                </label>
              );
            })}
          </Segments>
        </Field>
      ) : (
        <RadioGroup
          {...props}
          label={t('review.yourChoice')}
          options={options}
        />
      )}
      {entry && !entry.inBallot && (
        <>
          <Button
            variant="secondary"
            disabled={disabled || needsRationale}
            aria-describedby={needsRationale ? reasonId : undefined}
            onClick={() =>
              ballot.save({ action, value: { ...entry, inBallot: true } })
            }
          >
            {t('ballot.add')}
          </Button>
          {needsRationale && (
            <p
              id={reasonId}
              className="type-caption text-status-warning bg-status-warning-bg rounded-medium px-space-3 py-space-2 max-w-[36ch]"
            >
              {t('ballot.needsRationale')}
            </p>
          )}
        </>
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
      {entry?.inBallot && (!signing || segmented) && (
        <Button
          variant="text"
          disabled={disabled}
          onClick={() => {
            if (signing) ballot.remove({ action, value: entry });
            else ballot.save({ action, value: { ...entry, inBallot: false } });
          }}
        >
          {t('ballot.remove')}
        </Button>
      )}
      {ballot.savingHere && <p role="status">{t('ballot.saving')}</p>}
      {!signing && ballot.saveError && (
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
