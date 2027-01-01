'use client';

import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import {
  Sources,
  StatedPurpose,
} from '@/components/analytics/EarlyPaymentTable';
import { PaidDates } from '@/components/budget/PaidDates';
import { Money } from '@/components/formatting/Money';
import { StatePanel } from '@/components/ui/StatePanel';
import { Table } from '@/components/ui/Table';
import { getWalletEarlyPayments } from '@/services/requests/getWalletEarlyPayments';

/** Most addresses have no such payments, so nothing shows until there is something to say. */
export function VoterEarlyPayments({ address }: { address: string }) {
  const t = useTranslations('voter');
  const early = useTranslations('earlyTreasury');
  const { data, isError, isFetching, refetch } = useQuery({
    queryKey: ['voter', 'payments-before-governance', address],
    queryFn: ({ signal }) => getWalletEarlyPayments(address, signal),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  if (!data && !isError) return null;
  if (data && !data.payments.length) return null;
  return (
    <section aria-labelledby="voter-early-payments" className="min-w-0">
      <h3 id="voter-early-payments" className="type-title-md mb-space-4">
        {t('earlyPayments.title')}
      </h3>
      {data ? (
        <>
          <p className="mb-space-4 max-w-[960px]">{t('earlyPayments.body')}</p>
          <Table
            caption={t('earlyPayments.title')}
            // The section around it is already this landmark.
            scrollRegion={false}
            rows={data.payments}
            getRowKey={({ id }) => id}
            columns={[
              {
                key: 'date',
                header: early('columns.date'),
                width: '22%',
                cell: ({ firstPaidAt, lastPaidAt }) => (
                  <PaidDates first={firstPaidAt} last={lastPaidAt} />
                ),
              },
              {
                key: 'epoch',
                header: t('epochLabel'),
                mono: true,
                width: '12%',
                cell: ({ epoch }) => epoch,
              },
              {
                key: 'paid',
                header: early('columns.paid'),
                align: 'end',
                width: '18%',
                cell: ({ paid }) => <Money lovelace={paid} />,
              },
              {
                key: 'pot',
                header: t('earlyPayments.pot'),
                width: '18%',
                cell: ({ pot }) => t(`earlyPayments.${pot}`),
              },
              {
                key: 'purpose',
                header: early('columns.purpose'),
                width: '30%',
                cell: (payment) => (
                  <div className="gap-space-1 flex flex-col items-start">
                    <StatedPurpose entry={payment} />
                    {payment.sources.length > 0 && <Sources entry={payment} />}
                  </div>
                ),
              },
            ]}
          />
        </>
      ) : (
        <div role="alert">
          <StatePanel
            title={t('earlyPayments.failed')}
            actions={[
              {
                children: t('retry'),
                pending: isFetching,
                onClick: () => void refetch(),
              },
            ]}
          >
            {t('earlyPayments.failedBody')}
          </StatePanel>
        </div>
      )}
    </section>
  );
}
