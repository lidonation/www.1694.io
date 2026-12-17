'use client';

import { useRef, useState, type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { bech32 } from 'bech32';
import { z } from 'zod';
import Footer from '@/components/atoms/Footer';
import { Button } from '@/components/ui/Button';
import {
  CONFIGURED_NETWORK,
  CONFIGURED_NETWORK_ID_RAW,
  urls,
} from '@/constants/urls';
import type { FooterContributions, FooterMetric } from './footerContributions';

const networkIds = { mainnet: '1', preview: '0' } as const;
type Network = keyof typeof networkIds;
const decimal = z.string().regex(/^[0-9]{1,39}$/);
const cached = <T extends z.ZodType>(value: T) =>
  z.union([
    z.object({ state: z.enum(['loading', 'unavailable']) }),
    z.object({
      state: z.enum(['available', 'stale']),
      value,
      observedAt: z.iso.datetime(),
      checking: z.literal(true).optional(),
    }),
  ]);
const walletSchema = z.object({
  network: z.enum(['mainnet', 'preview']),
  address: z.string().nullable(),
  balance: cached(decimal),
  sponsorship: cached(
    z.object({ transactions: decimal, feesLovelace: decimal.nullable() }),
  ),
});

function formatAda(lovelace: string, locale: string) {
  const value = BigInt(lovelace);
  const scale = BigInt(1_000_000);
  const whole = new Intl.NumberFormat(locale).format(value / scale);
  const fraction = value % scale;
  if (!fraction) return `${whole} ADA`;
  const separator = new Intl.NumberFormat(locale)
    .formatToParts(0.1)
    .find(({ type }) => type === 'decimal')?.value;
  const digits = fraction.toString().padStart(6, '0').replace(/0+$/, '');
  const formatDigit = new Intl.NumberFormat(locale, { useGrouping: false });
  return `${whole}${separator ?? '.'}${Array.from(digits, (digit) => formatDigit.format(BigInt(digit))).join('')} ADA`;
}

function verifiedAddress(address: string | null | undefined, network: Network) {
  if (!address || address !== address.toLowerCase()) return null;
  const decoded = bech32.decodeUnsafe(address, 128);
  if (
    !decoded ||
    decoded.prefix !== (network === 'mainnet' ? 'addr' : 'addr_test')
  )
    return null;
  const bytes = bech32.fromWordsUnsafe(decoded.words);
  return bytes?.length === 29 &&
    bytes[0] === (network === 'mainnet' ? 0x61 : 0x60)
    ? address
    : null;
}

function DonationDetails({
  network,
  address,
  loading,
}: {
  network: string;
  address: string | null;
  loading: boolean;
}) {
  const t = useTranslations('footer.contribution.sponsorship');
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>(
    'idle',
  );
  async function copy() {
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  }
  return (
    <div className="space-y-3 [overflow-wrap:anywhere]">
      <p>{t('purpose')}</p>
      <p>{t('receivingNetwork', { network })}</p>
      {address ? (
        <>
          <p>
            <code dir="ltr" className="select-all">
              {address}
            </code>
          </p>
          <div className="[&>button]:h-auto [&>button]:min-h-11 [&>button]:max-w-full [&>button]:py-2 [&>button]:whitespace-normal">
            <Button type="button" onClick={copy}>
              {t('copyAddress')}
            </Button>
          </div>
        </>
      ) : (
        <p>{t(loading ? 'checkingAddress' : 'unverifiedAddress')}</p>
      )}
      <p role="status">{copyState === 'idle' ? '' : t(copyState)}</p>
    </div>
  );
}

export function FooterWithWallet({
  network,
  showTranslationVolunteers = false,
  contributions,
}: {
  network?: Network;
  showTranslationVolunteers?: boolean;
  contributions?: FooterContributions;
}) {
  const selectedNetwork = network ?? CONFIGURED_NETWORK;
  return (
    <NetworkFooter
      key={selectedNetwork}
      network={selectedNetwork}
      networkId={network ? networkIds[network] : CONFIGURED_NETWORK_ID_RAW}
      showTranslationVolunteers={showTranslationVolunteers}
      contributions={contributions}
    />
  );
}

function NetworkFooter({
  showTranslationVolunteers,
  network,
  networkId,
  contributions,
}: {
  network: Network;
  networkId: string | undefined;
  showTranslationVolunteers: boolean;
  contributions?: FooterContributions;
}) {
  const t = useTranslations('footer.contribution.sponsorship');
  const locale = useLocale();
  const queryClient = useQueryClient();
  const refreshRequested = useRef(false);
  const queryKey = ['footer-platform-wallet', network] as const;
  const query = useQuery({
    queryKey,
    queryFn: async ({ signal }) => {
      const refresh = refreshRequested.current;
      refreshRequested.current = false;
      const response = await fetch(
        `${urls.baseServerUrl.replace(/\/$/, '')}/footer/platform-wallet/${network}${refresh ? '?refresh=1' : ''}`,
        { signal, cache: 'no-store' },
      );
      if (!response.ok) throw new Error('Platform wallet unavailable');
      const data = walletSchema.parse(await response.json());
      if (data.network !== network)
        throw new Error('Platform wallet network mismatch');
      return data;
    },
    staleTime: 30_000,
    refetchOnMount: 'always',
    retry: false,
    refetchInterval: ({ state }) => {
      const { balance, sponsorship } = state.data ?? {};
      return [balance, sponsorship].some(
        (metric) =>
          metric?.state === 'loading' ||
          (metric && 'checking' in metric && metric.checking),
      )
        ? 3_000
        : 60_000;
    },
  });
  const networkLabel = t(network);
  const { balance, sponsorship } = query.data ?? {};
  const fallback = query.isPending ? 'loading' : 'unavailable';
  const address =
    query.isFetchedAfterMount && !query.isError
      ? verifiedAddress(query.data?.address, network)
      : null;
  function metric<T, Label extends ReactNode>(
    label: Label,
    entry: z.infer<ReturnType<typeof cached<z.ZodType<T>>>> | undefined,
    format: (value: T) => string | null,
  ): FooterMetric<Label> {
    if (!entry) return { label, state: fallback };
    if (entry.state === 'loading' || entry.state === 'unavailable')
      return { label, state: entry.state };
    if (!('value' in entry)) return { label, state: 'unavailable' };
    const value = format(entry.value);
    if (value === null) return { label, state: 'unavailable' };
    return {
      label,
      value,
      state: query.isError ? 'stale' : entry.state,
      observedAt: entry.observedAt,
    };
  }
  // Keep the network ID token in the prerendered markup so the shared image's
  // entrypoint can select the same translated label before and after hydration.
  const balanceLabel = (
    <span className="group/footer-network" data-network-id={networkId}>
      <span className="group-data-[network-id=1]/footer-network:hidden">
        {t('currentBalance', { network: t('preview') })}
      </span>
      <span className="hidden group-data-[network-id=1]/footer-network:inline">
        {t('currentBalance', { network: t('mainnet') })}
      </span>
    </span>
  );
  return (
    <Footer
      showTranslationVolunteers={showTranslationVolunteers}
      contributions={{
        ...contributions,
        sponsorship: {
          headline: metric(balanceLabel, balance, (value) =>
            formatAda(value, locale),
          ),
          groups: [
            {
              label: t('allTime'),
              metrics: [
                metric(
                  t('sponsoredTransactions'),
                  sponsorship,
                  ({ transactions }) =>
                    new Intl.NumberFormat(locale).format(BigInt(transactions)),
                ),
                metric(t('feesCovered'), sponsorship, ({ feesLovelace }) =>
                  feesLovelace === null
                    ? null
                    : formatAda(feesLovelace, locale),
                ),
              ],
            },
          ],
          onRefresh: async () => {
            await queryClient.cancelQueries({ queryKey, exact: true });
            refreshRequested.current = true;
            await query.refetch({ throwOnError: true });
          },
          dialog: (
            <DonationDetails
              key={address ?? ''}
              address={address}
              loading={!query.isFetchedAfterMount && query.isFetching}
              network={networkLabel}
            />
          ),
        },
      }}
    />
  );
}
