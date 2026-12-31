'use client';

import { useId, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Money } from '@/components/formatting/Money';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';
import { StatePanel } from '@/components/ui/StatePanel';
import { raisedPanel } from '@/components/ui/classes';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import { getEarlyTreasuryPayments } from '@/services/requests/getEarlyTreasuryPayments';
import { EarlyPaymentTable } from './EarlyPaymentTable';
import type { EarlyPayment, EarlyPaymentGroup } from './earlyTreasury.types';
import { lovelaceTotal } from './treasuryModel';

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="space-y-space-5">
      <h2 id={id} className="type-title-lg">
        {title}
      </h2>
      {children}
    </section>
  );
}

type Figure = { label: string; lovelace: string; note: string };

function Figures({ items }: { items: readonly Figure[] }) {
  return (
    <dl className="gap-space-4 grid md:grid-cols-3">
      {items.map(({ label, lovelace, note }) => (
        <div key={label} className={raisedPanel}>
          <dt className="type-body-small text-text-secondary">{label}</dt>
          <dd>
            <Money lovelace={lovelace} variant="figure" />
            <span className="type-body-small text-text-secondary block">
              {note}
            </span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

function TreasurySection({
  group: { paid, entries },
  all,
}: {
  group: EarlyPaymentGroup;
  all: readonly EarlyPayment[];
}) {
  const t = useTranslations('earlyTreasury');
  const transfers = entries.filter(({ kind }) => kind === 'transfer');
  const rounds = entries.filter(({ kind }) => kind === 'round');
  const total = (part: readonly EarlyPayment[]) =>
    lovelaceTotal(part.map((entry) => entry.paid));
  const wallets = new Set(
    transfers.flatMap((entry) =>
      entry.wallets.map(({ stakeAddress }) => stakeAddress),
    ),
  );
  return (
    <Section title={t('treasury')}>
      <Figures
        items={[
          {
            label: t('figures.total'),
            lovelace: paid,
            note: t('figures.entries', { count: entries.length }),
          },
          {
            label: t('figures.transfers', { count: transfers.length }),
            lovelace: total(transfers),
            note: t('figures.wallets', { count: wallets.size }),
          },
          {
            label: t('figures.small'),
            lovelace: total(rounds),
            note: t('figures.rounds', {
              payments: rounds.reduce(
                (sum, { recipients }) => sum + recipients,
                0,
              ),
              count: rounds.length,
            }),
          },
        ]}
      />
      <p className="type-body-small text-text-secondary">{t('notListed')}</p>
      <EarlyPaymentTable caption={t('treasury')} entries={entries} all={all} />
    </Section>
  );
}

function ReservesSection({
  group: { paid, entries },
  all,
}: {
  group: EarlyPaymentGroup;
  all: readonly EarlyPayment[];
}) {
  const t = useTranslations('earlyTreasury');
  const tests = entries.filter(({ test }) => test);
  return (
    <Section title={t('reserves')}>
      <p className="max-w-[960px]">{t('reservesBody')}</p>
      <Figures
        items={[
          {
            label: t('figures.reservesTotal'),
            lovelace: paid,
            note: [
              t('figures.entries', { count: entries.length - tests.length }),
              ...tests.map(({ epoch }) => t('figures.test', { epoch })),
            ].join(' · '),
          },
        ]}
      />
      <EarlyPaymentTable caption={t('reserves')} entries={entries} all={all} />
    </Section>
  );
}

function GroupPlaceholder({ figures }: { figures: number }) {
  return (
    <div aria-hidden="true" className="space-y-space-4">
      <div className="gap-space-4 grid md:grid-cols-3">
        {Array.from({ length: figures }, (_, card) => (
          <div key={card} className={`${raisedPanel} space-y-space-2`}>
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-7 w-3/4" />
            <Skeleton className="h-4 w-1/3" />
          </div>
        ))}
      </div>
      {[0, 1, 2, 3].map((row) => (
        <Skeleton key={row} className="h-14 w-full" />
      ))}
    </div>
  );
}

export function EarlyTreasuryPayments() {
  const t = useTranslations('earlyTreasury');
  const { data, isError, isFetching, refetch } = useQuery({
    queryKey: ['analytics', 'treasury-before-governance', CONFIGURED_NETWORK],
    queryFn: ({ signal }) => getEarlyTreasuryPayments(signal),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  if (data) {
    const all = [...data.treasury.entries, ...data.reserves.entries];
    if (!all.length) return <p>{t('empty')}</p>;
    return (
      <>
        {data.treasury.entries.length > 0 && (
          <TreasurySection group={data.treasury} all={all} />
        )}
        {data.reserves.entries.length > 0 && (
          <ReservesSection group={data.reserves} all={all} />
        )}
      </>
    );
  }
  if (isError)
    return (
      <div role="alert">
        <StatePanel
          title={t('error.title')}
          headingLevel={2}
          actions={[
            {
              children: t('error.retry'),
              pending: isFetching,
              pendingLabel: t('loading'),
              onClick: () => void refetch(),
            },
          ]}
        >
          {t('error.body')}
        </StatePanel>
      </div>
    );
  return (
    <>
      <Section title={t('treasury')}>
        <LoadingPlaceholder label={t('loading')}>
          <GroupPlaceholder figures={3} />
        </LoadingPlaceholder>
      </Section>
      <Section title={t('reserves')}>
        <p className="max-w-[960px]">{t('reservesBody')}</p>
        <GroupPlaceholder figures={1} />
      </Section>
    </>
  );
}
