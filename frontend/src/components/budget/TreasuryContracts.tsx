'use client';
import { useId, type ReactNode } from 'react';
import { Money } from '@/components/formatting/Money';
import { ExternalLink } from '@/components/ui/ExternalLink';
import { cx, raisedPanel } from '@/components/ui/classes';
import { usePreferences } from '@/hooks/usePreferences';
import { recordHandoff } from '@/lib/external/recordHandoff';
import { externalHandoff } from '@/lib/external/urls';
import {
  contractFlows,
  readingProblem,
  unitAmount,
  type ContractAsset,
  type GroupContracts,
  type LinkedContract,
} from '@/lib/treasuryTracking';
import { TrackingReading, TrackingUnavailable } from './TreasuryTracking';
import { useTrackingTranslations } from './useTrackingTranslations';

type Flow = (typeof contractFlows)[number];
const ADA = 'lovelace';
const main = ['received', 'paid', 'sentOut', 'returned', 'held'] as const;
const others = contractFlows.filter(
  (flow) => !(main as readonly Flow[]).includes(flow),
);
/** An asset we do not know has only its ID for a name. */
const isKnown = ({ unit, ticker }: ContractAsset) => unit !== ticker;

function Amounts({
  assets,
  flow,
}: {
  assets: readonly ContractAsset[];
  flow: Flow;
}) {
  const t = useTrackingTranslations();
  const moved = assets.filter((asset) => asset[flow] !== '0');
  const ada = assets.find(({ unit }) => unit === ADA);
  const shown = moved.filter((asset) => isKnown(asset) && asset !== ada);
  const unknown = moved.filter((asset) => !isKnown(asset)).length;
  return (
    <dd className="flex min-w-0 flex-col">
      {ada && (ada[flow] !== '0' || !shown.length) && (
        <Money value={unitAmount(ada[flow], ada.decimals)} context="signing" />
      )}
      {shown.map(({ unit, ticker, decimals, [flow]: amount }) => (
        <Money
          key={unit}
          currency={ticker}
          value={unitAmount(amount, decimals)}
          context="signing"
        />
      ))}
      {unknown > 0 && (
        <span className="text-text-secondary">
          {t('contracts.unknownTokens', { count: unknown })}
        </span>
      )}
    </dd>
  );
}

/** What came in, what went out and what is left, with ada and each token apart. */
function Figures({ assets }: { assets: readonly ContractAsset[] }) {
  const t = useTrackingTranslations();
  const also = others.filter((flow) => assets.some((a) => a[flow] !== '0'));
  const flows = (names: readonly Flow[]) =>
    names.map((flow) => (
      <div key={flow} className="gap-space-1 flex min-w-0 flex-col">
        <dt className="type-caption text-text-secondary">
          {t(`flow.${flow}`)}
        </dt>
        <Amounts assets={assets} flow={flow} />
      </div>
    ));
  return (
    <dl className="type-body-small gap-x-space-4 gap-y-space-3 grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,9.5rem),1fr))]">
      {flows(main)}
      {flows(also)}
    </dl>
  );
}

function ContractLink({
  contract: { address, budgetUrl },
  name,
}: {
  contract: LinkedContract;
  name: string;
}) {
  const t = useTrackingTranslations();
  const { explorer } = usePreferences().preferences;
  const budget = budgetUrl && recordHandoff(budgetUrl, 'Sundae');
  if (budget)
    return (
      <ExternalLink
        handoff={budget}
        label={t('contracts.budgetOf', { contract: name })}
      >
        {t('contracts.budget')}
      </ExternalLink>
    );
  if (!address) return null;
  return (
    <ExternalLink
      // The tracked contracts are on Mainnet on every site.
      handoff={externalHandoff('address', address, {
        explorer,
        network: 'mainnet',
      })}
      label={t('contracts.addressOf', { contract: name })}
    >
      {t('contracts.address')}
    </ExternalLink>
  );
}

/** One row for each contract. The date stands beside a row only when the rows have no common one. */
export function TreasuryContractRows({
  contracts,
  heading: Heading = 'h3',
  dated = false,
}: {
  contracts: readonly (LinkedContract & {
    name?: string | null;
    cycleLabel?: string;
  })[];
  heading?: 'h3' | 'h4';
  dated?: boolean;
}) {
  const t = useTrackingTranslations();
  const id = useId();
  return (
    <ul className="gap-space-4 flex min-w-0 flex-col">
      {contracts.map((contract) => {
        const { instanceId, reading, assets, uncollected } = contract;
        const published = contract.name ?? contract.label;
        const name = published ?? instanceId;
        const headingId = `${id}-${instanceId}`;
        return (
          <li
            key={instanceId}
            aria-labelledby={headingId}
            data-contract={instanceId}
            className={cx(raisedPanel, 'gap-space-3 flex flex-col')}
          >
            <div className="gap-x-space-4 gap-y-space-2 flex min-w-0 flex-wrap items-start justify-between">
              <div className="min-w-0">
                <Heading
                  id={headingId}
                  translate="no"
                  className={cx(
                    'type-title-sm wrap-anywhere',
                    !published && 'type-mono',
                  )}
                >
                  {name}
                </Heading>
                {contract.cycleLabel && (
                  <p
                    lang="en"
                    translate="no"
                    className="type-caption text-text-secondary"
                  >
                    {contract.cycleLabel}
                  </p>
                )}
              </div>
              <ContractLink contract={contract} name={name} />
            </div>
            {assets ? (
              <>
                <Figures assets={assets} />
                {uncollected !== null && uncollected !== '0' && (
                  <p className="type-body-small">
                    {t('uncollected')}:{' '}
                    <Money
                      value={unitAmount(uncollected, 6)}
                      context="signing"
                    />
                  </p>
                )}
                {dated && <TrackingReading reading={reading} />}
              </>
            ) : (
              <TrackingUnavailable
                problem={readingProblem(reading) ?? 'not-read'}
                reading={reading}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Total({ total }: { total: NonNullable<GroupContracts['total']> }) {
  const t = useTrackingTranslations();
  const id = useId();
  const within = total.filter(
    (asset) => asset.movedWithin !== '0' && isKnown(asset),
  );
  return (
    <section
      aria-labelledby={id}
      data-contract-total
      className={cx(raisedPanel, 'gap-space-3 flex flex-col')}
    >
      <h3 id={id} className="type-title-sm">
        {t('contracts.total')}
      </h3>
      <Figures assets={total} />
      {within.length > 0 && (
        <div className="type-body-small">
          <p>{t('contracts.movedWithin')}</p>
          <ul>
            {within.map(({ unit, ticker, decimals, movedWithin }) => (
              <li key={unit}>
                <Money
                  currency={ticker}
                  value={unitAmount(movedWithin, decimals)}
                  context="signing"
                />
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/** Every treasury contract of one group, and what they did together. */
export function GroupTreasuryContracts({
  data: { contracts, reading, total },
  cycleLabels = {},
}: {
  data: GroupContracts;
  cycleLabels?: Readonly<Record<string, string>>;
}) {
  const t = useTrackingTranslations();
  if (!reading) return null;
  let sum: ReactNode = null;
  if (contracts.length > 1)
    sum = total ? (
      <Total total={total} />
    ) : (
      <p className="type-body-small">{t('contracts.noTotal')}</p>
    );
  return (
    <>
      <p className="type-body-small text-text-secondary">
        {t('contracts.lead')}
      </p>
      {total && <TrackingReading reading={reading} />}
      {sum}
      <TreasuryContractRows
        contracts={contracts.map((contract) => ({
          ...contract,
          cycleLabel: cycleLabels[contract.cycle],
        }))}
        dated={!total}
      />
    </>
  );
}
