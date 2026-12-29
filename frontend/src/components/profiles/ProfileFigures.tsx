'use client';
import { LiveStakeObservation } from '@/components/formatting/LiveStakeObservation';
import { Money } from '@/components/formatting/Money';

import { useLocale, useTranslations } from 'next-intl';
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/react/tooltip';
import { Icon } from '@/components/ui/Icon';
import { focusRing, tooltipContent } from '@/components/ui/classes';
import { Link } from '@/navigation';
import { profileTabPath } from '@/lib/profileTabs';
import type { SingleDRep } from '../../../types/api';
import type { ReactNode } from 'react';

export function knownAmount(value: unknown): number | null {
  if (
    (typeof value !== 'string' && typeof value !== 'number') ||
    String(value).trim() === ''
  )
    return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

export function relativeChange(
  current: unknown,
  previous: unknown,
): number | null {
  const now = knownAmount(current),
    before = knownAmount(previous);
  if (now === null || before === null || (before === 0 && now > 0)) return null;
  const change =
    before === 0 ? 0 : Number((((now - before) / before) * 100).toFixed(2));
  return Number.isFinite(change) ? change : null;
}

export function FigureDefinition({
  label,
  definition,
}: {
  label: string;
  definition: string;
}) {
  const t = useTranslations('profilePublic');
  return (
    <Tooltip type="description">
      <TooltipTrigger
        aria-label={t('definitionLabel', { figure: label })}
        className={`text-text-secondary rounded-small inline-flex size-6 shrink-0 items-center justify-center ${focusRing}`}
      >
        <Icon name="info" size={16} />
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={8} className={tooltipContent}>
        {definition}
      </TooltipContent>
    </Tooltip>
  );
}

function Figure({
  label,
  definition,
  value,
  total,
  previous,
  asOf,
  ada,
  href,
}: {
  label: string;
  definition: string;
  value: unknown;
  total?: unknown;
  previous?: unknown;
  asOf?: string | null;
  ada?: boolean;
  href?: string;
}) {
  const t = useTranslations('profilePublic');
  const states = useTranslations('profileStates');
  const locale = useLocale();
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const percent = new Intl.NumberFormat(locale, {
    style: 'percent',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const amount = knownAmount(value),
    denominator = knownAmount(total);
  const change = relativeChange(value, previous);
  const ratio =
    amount !== null && denominator !== null && denominator > 0
      ? amount / denominator
      : null;
  const share = ratio !== null && Number.isFinite(ratio) ? ratio : null;
  let shareText: string | null = null;
  if (share === 0)
    shareText = new Intl.NumberFormat(locale, { style: 'percent' }).format(0);
  else if (share !== null && share < 0.0001)
    shareText = `<${percent.format(0.0001)}`;
  else if (share !== null) shareText = percent.format(share);
  let changeClass = 'text-text-secondary';
  let changeMessage: 'changeUp' | 'changeDown' | 'changeNone' = 'changeNone';
  if (change !== null && change > 0) {
    changeClass = 'text-status-success';
    changeMessage = 'changeUp';
  }
  if (change !== null && change < 0) {
    changeClass = 'text-status-danger';
    changeMessage = 'changeDown';
  }
  let changeText = `— ${t('noChange')}`;
  if (change !== null && change !== 0)
    changeText = `${change > 0 ? '↑ +' : '↓ −'}${percent.format(Math.abs(change) / 100)}`;
  let amountText: ReactNode = states('notAvailable');
  if (amount !== null)
    amountText = ada ? (
      <Money
        value={typeof value === 'string' ? value : amount}
        context="headline"
        tooltip={!href}
      />
    ) : (
      number.format(amount)
    );
  return (
    <div className="min-w-0">
      <dt className="type-caption text-text-secondary gap-space-1 flex items-center">
        {label}
        <FigureDefinition label={label} definition={definition} />
      </dt>
      <dd className="gap-space-1 flex min-w-0 flex-col wrap-anywhere">
        {href ? (
          <Link
            href={href}
            className={`type-title-sm text-action-primary rounded-small self-start underline ${focusRing}`}
          >
            {amountText}
          </Link>
        ) : (
          <span className="type-title-sm">{amountText}</span>
        )}
        <LiveStakeObservation asOf={asOf} />
        {shareText !== null && (
          <span className="type-caption text-text-secondary">
            {t('share', { percent: shareText })}
          </span>
        )}
        {change !== null && (
          <span className={`type-caption ${changeClass}`}>
            <span className="sr-only">
              {t(changeMessage, {
                figure: label,
                percent: percent.format(Math.abs(change) / 100),
              })}
            </span>
            <span aria-hidden="true">{changeText}</span>
          </span>
        )}
      </dd>
    </div>
  );
}

export function ProfileFigures({
  drep,
  participation,
  automatic = false,
}: {
  drep: SingleDRep;
  participation?: ReactNode;
  automatic?: boolean;
}) {
  const t = useTranslations('profilePublic'),
    states = useTranslations('profileStates');
  const metrics = drep.profile_metrics;
  return (
    <dl className="gap-space-5 grid w-full min-w-0 grid-cols-2 md:grid-cols-4">
      <Figure
        label={states('votingPower')}
        definition={t('votingPowerDefinition')}
        value={drep.voting_power}
        total={metrics?.total_voting_power}
        previous={metrics?.previous_epoch?.voting_power}
        ada
      />
      <Figure
        label={states('liveStake')}
        definition={t('liveStakeDefinition')}
        value={drep.live_stake}
        asOf={drep.live_stake_as_of}
        previous={metrics?.previous_epoch?.live_stake}
        ada
      />
      <Figure
        label={states('delegators')}
        definition={t('delegatorsDefinition')}
        value={drep.delegation_vote_count}
        total={metrics?.total_delegators}
        previous={metrics?.previous_epoch?.delegators}
        href={profileTabPath(drep.view || '', 'delegators')}
      />
      {!automatic && (
        <div className="min-w-0">
          <dt className="type-caption text-text-secondary gap-space-1 flex items-center">
            <Link
              className={`text-action-primary rounded-small underline ${focusRing}`}
              href={profileTabPath(drep.view || '', 'votes')}
            >
              {t('participation')}
            </Link>
            <FigureDefinition
              label={t('participation')}
              definition={t('participationDefinition')}
            />
          </dt>
          <dd>{participation}</dd>
        </div>
      )}
    </dl>
  );
}
