import { useFormatter, useTranslations } from 'next-intl';
import type { GovernanceActionDetailRecord } from '@/services/requests/governanceActionDetail.contract';
import type { VotingBody } from '../../../types/governance-tally';

const bodies = ['drep', 'spo', 'committee'] as const;

function turnout(
  body: VotingBody,
  row: GovernanceActionDetailRecord['votes']['cast'][number] | undefined,
) {
  if (!row || row.didNotVote === null) return null;
  const voted = row.yes + row.no + row.abstain;
  // The stake-weighted bodies' cast counts include voters outside the active
  // snapshot. Only an observed zero can be combined with the non-voter count.
  if (body !== 'committee' && voted !== 0) return null;
  const total = voted + row.didNotVote;
  return total > 0 ? { voted, total, share: voted / total } : null;
}

/** Why a body has no figures: eligibility unknown, DRep bootstrap, or not a voter. */
function ineligibleMessage(
  body: VotingBody,
  uncertainPool: boolean,
  bootstrapDrep: boolean,
) {
  if (body === 'spo' && uncertainPool)
    return 'participation.eligibilityUnknown';
  if (body === 'drep' && bootstrapDrep) return 'participation.bootstrap';
  return 'participation.ineligible';
}

export function ActionVoteParticipation({
  record,
}: {
  record: GovernanceActionDetailRecord;
}) {
  const t = useTranslations('governanceActionDetail');
  const format = useFormatter();
  // Same precision as GovernanceTallyRows, which renders these figures below.
  const percent = (fraction: number) =>
    format.number(fraction, {
      style: 'percent',
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
  const thresholdPercent = (fraction: number) =>
    format.number(fraction, { style: 'percent', maximumFractionDigits: 2 });
  const { votes } = record;
  // An empty roster from an unavailable read is not proof of ineligibility.
  if (votes.votingBodies.length === 0) return null;
  const info = record.type === 'info';
  const model = bodies.map((body) => {
    const eligible =
      votes.votingBodies.includes(body) &&
      !(body === 'drep' && votes.bootstrapPhase === true);
    const tally = votes.tallies.find((row) => row.body === body);
    const threshold = eligible && !info ? (tally?.threshold ?? null) : null;
    const yes = tally?.yesPercentage ?? null;
    const no = tally?.noPercentage ?? null;
    const hasRatio = yes !== null && no !== null && yes + no > 0;
    return {
      body,
      eligible,
      threshold,
      yes: hasRatio ? yes : null,
      turnout: eligible
        ? turnout(
            body,
            votes.cast.find((row) => row.body === body),
          )
        : null,
    };
  });
  const applicable = model.filter((row) => row.eligible);
  const met = applicable.filter(
    ({ threshold, yes }) =>
      threshold !== null && yes !== null && yes >= threshold,
  ).length;
  const known = applicable.filter(
    ({ threshold, yes }) => threshold !== null && yes !== null,
  ).length;
  const uncertainPool =
    record.type === 'parameter-change' &&
    votes.securityRelevant === null &&
    !votes.votingBodies.includes('spo');
  const bootstrapDrep =
    votes.bootstrapPhase === true && votes.votingBodies.includes('drep');

  return (
    <div
      className="gap-space-4 flex min-w-0 flex-col"
      data-vote-participation=""
    >
      {!info &&
        !uncertainPool &&
        applicable.length > 0 &&
        known === applicable.length && (
          <p className="type-caption-strong">
            {t('participation.thresholdsMet', {
              met,
              total: applicable.length,
            })}
          </p>
        )}
      <p className="type-caption text-text-secondary">
        {t('participation.snapshot')}
      </p>
      <div className="gap-space-4 grid min-w-0 lg:grid-cols-3">
        {model.map(({ body, eligible, threshold, yes, turnout }) => (
          <div
            key={body}
            data-voting-body={body}
            className="gap-space-2 p-space-4 border-border-subtle rounded-medium flex min-w-0 flex-col border"
          >
            <h3 className="type-body-strong">{t(`body.${body}`)}</h3>
            {!eligible ? (
              <p
                data-voting-ineligible={
                  body === 'spo' && uncertainPool ? undefined : ''
                }
                className="type-caption text-text-secondary"
              >
                {t(ineligibleMessage(body, uncertainPool, bootstrapDrep))}
              </p>
            ) : (
              <>
                <p className="type-caption text-text-secondary">
                  {t('participation.turnout')}
                </p>
                {turnout ? (
                  <>
                    <p className="type-title-md" data-turnout-value="">
                      {percent(turnout.share)}
                    </p>
                    <p className="type-caption text-text-secondary">
                      {t('participation.voted', {
                        voted: turnout.voted,
                        total: turnout.total,
                      })}
                    </p>
                    <div
                      aria-hidden="true"
                      className="bg-surface-sunken flex h-2 rounded-full"
                    >
                      <span
                        className="bg-action-primary rounded-full"
                        style={{ width: `${100 * turnout.share}%` }}
                      />
                    </div>
                  </>
                ) : (
                  <p className="type-caption text-text-secondary">
                    {t('participation.turnoutUnavailable')}
                  </p>
                )}
                {!info && (
                  <div className="gap-space-2 pt-space-3 border-border-subtle flex flex-col border-t">
                    <p className="type-caption-strong">
                      {yes === null
                        ? t('participation.supportUnavailable')
                        : t('participation.yesShare', {
                            value: percent(yes / 100),
                          })}
                    </p>
                    {yes !== null && (
                      <div
                        aria-hidden="true"
                        className="bg-surface-sunken relative flex h-3 rounded-full"
                        data-vote-support=""
                      >
                        <span
                          className="bg-status-success rounded-full"
                          style={{ width: `${yes}%` }}
                        />
                        {threshold !== null && (
                          <span
                            data-vote-threshold=""
                            className="border-text-primary absolute -top-1 -bottom-1 border-s-2"
                            style={{
                              insetInlineStart: `clamp(0px, calc(${threshold}% - 1px), calc(100% - 2px))`,
                            }}
                          />
                        )}
                      </div>
                    )}
                    <p className="type-caption text-text-secondary">
                      {threshold === null
                        ? t('participation.thresholdUnavailable')
                        : t('participation.required', {
                            value: thresholdPercent(threshold / 100),
                          })}
                    </p>
                  </div>
                )}
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
