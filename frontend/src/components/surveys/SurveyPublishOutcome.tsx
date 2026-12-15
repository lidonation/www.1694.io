'use client';

import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { usePathname } from 'next/navigation';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { RoleSigning } from '@/components/votingCenter/RoleSigning';
import type {
  SigningActions,
  SigningTransaction,
} from '@/components/votingCenter/roleSigning.types';
import { checkVotingFees, errorCode } from '@/lib/cardano/votingCenterFees';
import type { CardanoApiWallet } from '@/models/wallet';
import axios from '@/services/axiosInstance';
import type {
  SurveyBuild,
  SurveyTransaction,
} from '@/services/requests/surveyBuilder';

type OutcomeCopy = { confirmed: ReactNode; submitted: string; offline: string };

const roleVotes = '/voting-center/role-votes';
type Batch = { transactions: SigningTransaction[] };
const inProgress = (state?: string) =>
  state === 'pending' || state === 'submitted';

function Copy({ text, label }: { text: string; label: string }) {
  const t = useTranslations('surveyBuilder');
  const [status, setStatus] = useState<'copied' | 'copyFailed'>();
  return (
    <div>
      <Button
        type="button"
        variant="secondary"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setStatus('copied');
          } catch {
            setStatus('copyFailed');
          }
        }}
      >
        {label}
      </Button>
      <span role="status" className="ms-2">
        {status && t(status)}
      </span>
    </div>
  );
}

function LinkKit({ hash }: { hash: string }) {
  const t = useTranslations('surveyBuilder');
  const kit = useQuery({
    queryKey: ['surveys', 'link-kit', hash],
    queryFn: async ({ signal }) =>
      (
        await axios.get<{ '@context': object; body: { cip179: object } }>(
          `/surveys/${hash}/0/link-kit`,
          { signal },
        )
      ).data,
    retry: false,
  });
  const context = kit.data?.['@context'];
  const body = kit.data?.body?.cip179;
  return (
    <section className="space-y-3">
      <h3 className="type-title-sm">{t('linkKit')}</h3>
      {context && body ? (
        <>
          <pre className="wrap-anywhere whitespace-pre-wrap">
            {JSON.stringify(body, null, 2)}
          </pre>
          <Copy label={t('copyBody')} text={JSON.stringify(body, null, 2)} />
          <Copy
            label={t('copyContext')}
            text={JSON.stringify({ '@context': context }, null, 2)}
          />
          <p>{t('submitAnchor')}</p>
        </>
      ) : kit.isPending ? (
        <p role="status">{t('checking')}</p>
      ) : (
        <>
          <p>{t('kitUnavailable')}</p>
          <Button
            type="button"
            variant="secondary"
            onClick={() => void kit.refetch()}
          >
            {t('checkAgain')}
          </Button>
        </>
      )}
    </section>
  );
}

function Published({ build }: { build: SurveyBuild }) {
  const t = useTranslations('surveyBuilder');
  const pathname = usePathname();
  const href = pathname.replace(/\/new\/?$/, `/${build.txHash}/0`);
  return (
    <div className="space-y-4">
      <Alert kind="success" title={t('published')}>
        <code className="wrap-anywhere">{build.txHash}#0</code>
      </Alert>
      <Button
        href={href.replace(/^\/[^/]+(?=\/cardano-governance-surveys)/, '')}
        variant="text"
      >
        {t('viewSurvey')}
      </Button>
      <Copy
        text={new URL(href, window.location.origin).href}
        label={t('copyLink')}
      />
      {build.submitActionInEpoch !== undefined && (
        <LinkKit hash={build.txHash} />
      )}
    </div>
  );
}

function Progress({
  state,
  failed,
  checking,
  refresh,
  reset,
  submitted,
}: {
  submitted?: string;
  state?: string;
  failed?: boolean;
  checking: boolean;
  refresh: () => void;
  reset: () => void;
}) {
  const t = useTranslations('surveyBuilder');
  const terminal = state === 'rejected' || state === 'expired';
  return (
    <div className="space-y-3">
      <Alert
        kind={terminal || failed ? 'danger' : 'info'}
        title={
          terminal
            ? t(state)
            : failed
              ? t('statusFailed')
              : (submitted ?? t('submitted'))
        }
      >
        {null}
      </Alert>
      {terminal ? (
        <Button type="button" onClick={reset}>
          {t('backToReview')}
        </Button>
      ) : (
        <Button
          type="button"
          variant="secondary"
          disabled={checking}
          onClick={refresh}
        >
          {t('checkAgain')}
        </Button>
      )}
    </div>
  );
}

export function SurveyWalletOutcome({
  build,
  reset,
}: {
  build: SurveyBuild;
  reset: () => void;
}) {
  return (
    <SurveyWalletProgress
      build={build}
      reset={reset}
      copy={{ confirmed: <Published build={build} /> }}
    />
  );
}

export function SurveyWalletProgress({
  build,
  reset,
  copy,
}: {
  build: SurveyTransaction;
  reset: () => void;
  copy: Pick<OutcomeCopy, 'confirmed'> &
    Partial<Pick<OutcomeCopy, 'submitted'>>;
}) {
  const status = useQuery({
    queryKey: ['surveys', 'transaction', build.txHash],
    queryFn: async () => {
      const answer = await checkVotingFees(build.txHash);
      if (answer.txHash !== build.txHash)
        throw new Error('transaction_mismatch');
      return answer;
    },
    retry: false,
    refetchInterval: (query) =>
      query.state.status !== 'error' &&
      !['confirmed', 'rejected', 'expired'].includes(
        query.state.data?.state ?? '',
      )
        ? 10_000
        : false,
  });
  if (status.data?.state === 'confirmed') return copy.confirmed;
  return (
    <Progress
      submitted={copy.submitted}
      state={status.data?.state}
      failed={status.isError}
      checking={status.isFetching}
      refresh={() => void status.refetch()}
      reset={reset}
    />
  );
}

type OfflineProps = {
  credential: string;
  wallet: CardanoApiWallet;
  reset: () => void;
};

export function SurveyOfflineSigning({
  build,
  ...props
}: OfflineProps & { build: Extract<SurveyBuild, { signing: 'offline' }> }) {
  const t = useTranslations('surveyBuilder');
  return (
    <SurveyOfflineProgress
      {...props}
      build={build}
      copy={{
        confirmed: <Published build={build} />,
        submitted: t('submitted'),
        offline: t('offlineSurvey'),
      }}
    />
  );
}

export function SurveyOfflineProgress({
  build,
  credential,
  wallet,
  reset,
  copy,
}: OfflineProps & {
  build: Extract<SurveyTransaction, { signing: 'offline' }>;
  copy: OutcomeCopy;
}) {
  const endpoint = `${roleVotes}/batches/${build.batchId}`;
  const batch = useQuery({
    queryKey: ['surveys', 'offline', build.batchId, credential],
    queryFn: async () => {
      const { data } = await axios.get<Batch>(endpoint);
      if (
        data.transactions.length !== 1 ||
        data.transactions[0].txHash !== build.txHash
      )
        throw new Error('transaction_mismatch');
      return data.transactions[0];
    },
    refetchInterval: (query) =>
      inProgress(query.state.data?.state) ? 10_000 : false,
    retry: false,
  });
  const actions: SigningActions = {
    signPayment: (tx) => wallet.signTx(tx.file.envelope.cborHex, true),
    async verify(_, txHash, proof) {
      try {
        await axios.post(`${roleVotes}/${txHash}/signature`, {
          ...proof,
          credential,
        });
      } catch (error) {
        throw new Error(String(errorCode(error) ?? 'signature_refused'));
      }
      await batch.refetch();
    },
    async send() {
      try {
        await axios.post(`${endpoint}/send`);
      } finally {
        await batch.refetch();
      }
    },
  };
  if (batch.data?.state === 'confirmed') return copy.confirmed;
  if (
    batch.data &&
    ['expired', 'rejected', 'pending', 'submitted'].includes(batch.data.state)
  )
    return (
      <Progress
        submitted={copy.submitted}
        state={batch.data.state}
        failed={batch.isError}
        checking={batch.isFetching}
        refresh={() => void batch.refetch()}
        reset={reset}
      />
    );
  return (
    <>
      <RoleSigning
        actions={actions}
        load={
          batch.isError
            ? { state: 'failed', retry: () => void batch.refetch() }
            : batch.data
              ? {
                  state: 'loaded',
                  batch: { id: build.batchId, transactions: [batch.data] },
                }
              : { state: 'loading' }
        }
      />
      <p>{copy.offline}</p>
    </>
  );
}
