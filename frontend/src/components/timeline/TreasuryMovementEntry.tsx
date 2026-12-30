import { useTranslations } from 'next-intl';
import { Money } from '@/components/formatting/Money';
import { Badge } from '@/components/ui/Badge';
import { ExplorerLink } from '@/components/ui/ExternalLink';
import { Link } from '@/components/ui/Link';
import { headerDestinations } from '@/components/layout/header.types';
import type { ActivityTreasury } from '../../../../backend/src/activity/activity.types';

const titles = {
  paid: 'treasuryPaid',
  paused: 'treasuryPaused',
  resumed: 'treasuryResumed',
  returned: 'treasuryReturned',
  sent_out: 'treasurySentOut',
} as const satisfies Record<ActivityTreasury['event'], string>;

/** What one transaction did with treasury money, for the projects or contracts it came from. */
export function TreasuryMovementEntry({
  treasury: {
    event,
    txHash,
    amounts,
    unknownTokens,
    unavailable,
    milestones,
    sources,
  },
  headingId,
}: {
  treasury: ActivityTreasury;
  headingId?: string;
}) {
  const t = useTranslations('pulse');
  const timeline = useTranslations('timeline');
  const title = t(titles[event], { count: milestones ?? 0 });
  return (
    <div className="gap-space-2 type-body-small flex min-w-0 flex-col">
      <h4 id={headingId} className="type-label">
        {title}
      </h4>
      {amounts ? (
        <p className="gap-x-space-3 gap-y-space-1 flex flex-wrap">
          {amounts.map(({ asset, amount }) => (
            <Money key={asset} currency={asset} value={amount} />
          ))}
          {unknownTokens ? (
            <span>{t('treasuryUnknownTokens', { count: unknownTokens })}</span>
          ) : null}
        </p>
      ) : (
        <div className="gap-space-1 flex flex-col items-start">
          <Badge kind="neutral" outlined mark="ring">
            {timeline('notAvailable')}
          </Badge>
          <p>
            {t(
              unavailable === 'unbalanced'
                ? 'treasuryUnbalanced'
                : 'treasuryNotRead',
            )}
          </p>
        </div>
      )}
      {sources.map(({ name, actions }, index) => {
        const label = name ?? t('treasuryContract');
        return (
          <div key={`${label} ${actions.join()}`} className="min-w-0">
            <p
              className="wrap-anywhere"
              translate={name === null ? undefined : 'no'}
            >
              {label}
            </p>
            <div className="gap-x-space-4 flex flex-wrap">
              {actions.map((action, i) => {
                const place = {
                  number: i + 1,
                  count: actions.length,
                  name: label,
                };
                return (
                  <span
                    key={action}
                    className="inline-flex min-h-11 items-center"
                  >
                    <Link
                      href={`${headerDestinations.onChain}/${encodeURIComponent(action)}`}
                      aria-label={t('treasuryActionName', place)}
                    >
                      {t('treasuryAction', place)}
                    </Link>
                  </span>
                );
              })}
              {index === sources.length - 1 ? (
                <span className="inline-flex min-h-11 items-center">
                  <ExplorerLink
                    kind="transaction"
                    id={txHash}
                    label={timeline('transactionName', { event: title })}
                  >
                    {timeline('transaction')}
                  </ExplorerLink>
                </span>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}
