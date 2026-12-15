'use client';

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
import type { SurveyBuild } from '@/services/requests/surveyBuilder';
import { SurveyCopy, SurveyLinkKit } from './SurveyLinkKit';

const roleVotes = '/voting-center/role-votes';
type Batch = { transactions: SigningTransaction[] };
const inProgress = (state?: string) =>
  state === 'pending' || state === 'submitted';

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
}: {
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
        title={t(terminal ? state : failed ? 'statusFailed' : 'submitted')}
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
  const status = useQuery({
    queryKey: ['surveys', 'publish', build.txHash],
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
  if (status.data?.state === 'confirmed') return <Published build={build} />;
  return (
    <Progress
      state={status.data?.state}
      failed={status.isError}
      checking={status.isFetching}
      refresh={() => void status.refetch()}
      reset={reset}
    />
  );
}

export function SurveyOfflineSigning({
  build,
  credential,
  wallet,
  reset,
}: {
  build: Extract<SurveyBuild, { signing: 'offline' }>;
  credential: string;
  wallet: CardanoApiWallet;
  reset: () => void;
}) {
  const t = useTranslations('surveyBuilder');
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
  if (batch.data?.state === 'confirmed') return <Published build={build} />;
  if (
    batch.data &&
    ['expired', 'rejected', 'pending', 'submitted'].includes(batch.data.state)
  )
    return (
      <Progress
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
      <p>{t('offlineSurvey')}</p>
    </>
  );
}
