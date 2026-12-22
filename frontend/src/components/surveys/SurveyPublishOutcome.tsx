'use client';

import { useEffect, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { usePathname } from 'next/navigation';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { RoleSigning } from '@/components/votingCenter/RoleSigning';
import { sendSignedBatch } from '@/components/votingCenter/sendSignedBatch';
import type {
  SigningActions,
  SigningTransaction,
} from '@/components/votingCenter/roleSigning.types';
import { checkVotingFees, errorCode } from '@/lib/cardano/votingCenterFees';
import type { CardanoApiWallet } from '@/models/wallet';
import axios from '@/services/axiosInstance';
import type {
  SurveyAnswerTransaction,
  SurveyBuild,
  SurveyTransaction,
} from '@/services/requests/surveyBuilder';
import { SurveyCopy, SurveyLinkKit } from './SurveyLinkKit';

type OutcomeCopy = {
  confirmed: ReactNode;
  submitted: string;
  offline: string;
  title?: string;
};

const roleVotes = '/voting-center/role-votes';
type Batch = { transactions: SigningTransaction[] };
const inProgress = (state?: string) =>
  state === 'pending' || state === 'submitted';

/** Tells the page once a wallet- or offline-signed transaction is on chain. */
function useReportConfirmed(
  txHash: string,
  confirmed: boolean,
  onConfirmed?: (hash: string) => void,
) {
  useEffect(() => {
    if (confirmed) onConfirmed?.(txHash);
  }, [txHash, confirmed, onConfirmed]);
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
      <SurveyCopy
        text={new URL(href, window.location.origin).href}
        label={t('copyLink')}
      />
      {build.submitActionInEpoch !== undefined && (
        <SurveyLinkKit reference={{ tx: build.txHash, index: 0 }} nested />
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
  let title = submitted ?? t('submitted');
  if (terminal) title = t(state);
  else if (failed) title = t('statusFailed');
  return (
    <div className="space-y-3">
      <Alert kind={terminal || failed ? 'danger' : 'info'} title={title}>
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
  onConfirmed,
}: {
  build: SurveyTransaction | SurveyAnswerTransaction;
  reset: () => void;
  onConfirmed?: (hash: string) => void;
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
  const confirmed = status.data?.state === 'confirmed';
  useReportConfirmed(build.txHash, confirmed, onConfirmed);
  if (confirmed) return copy.confirmed;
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
  /** Absent when 1694.io pays the fee and there is nothing for a wallet to sign. */
  wallet?: CardanoApiWallet;
  reset: () => void;
  onConfirmed?: (hash: string) => void;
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
        title: t('offlineSurveyTitle'),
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
  preferOfflinePayment,
  onConfirmed,
}: OfflineProps & {
  build: { batchId: string; txHash: string };
  copy: OutcomeCopy;
  preferOfflinePayment?: boolean;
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
    preferOfflinePayment,
    signPayment: wallet
      ? (tx) => wallet.signTx(tx.file.envelope.cborHex, true)
      : undefined,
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
        await sendSignedBatch(endpoint);
      } finally {
        await batch.refetch();
      }
    },
  };
  const confirmed = batch.data?.state === 'confirmed';
  useReportConfirmed(build.txHash, confirmed, onConfirmed);
  if (confirmed) return copy.confirmed;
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
        title={copy.title}
        actions={actions}
        load={
          // A failed re-read keeps the loaded batch, and with it the send's outcome.
          batch.data
            ? {
                state: 'loaded',
                batch: { id: build.batchId, transactions: [batch.data] },
              }
            : batch.isError
              ? { state: 'failed', retry: () => void batch.refetch() }
              : { state: 'loading' }
        }
      />
      <p>{copy.offline}</p>
    </>
  );
}
