'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { errorCode } from '@/lib/cardano/votingCenterFees';
import { planRoleBallot } from '@/services/requests/roleVotePlan';
import type { Choice } from '@/services/requests/votingCenter';
import axios from '@/services/axiosInstance';
import { RoleSigning } from './RoleSigning';
import { sendSignedBatch } from './sendSignedBatch';
import type {
  SigningActions,
  SigningBatch,
  SigningLoad,
  SigningTransaction,
} from './roleSigning.types';

const base = '/voting-center/role-votes';
type Batch = { batchId: string; transactions: SigningTransaction[] };
export type OfflineVote = {
  action: string;
  choice: Choice;
  rationale: { url: string; hash: string } | null;
  includeSurvey: boolean;
};
/** Signed transactions as a receipt keeps them. */
export const sentVotes = (transactions: readonly SigningTransaction[]) =>
  transactions.map(({ txHash, votes }) => ({
    hash: txHash,
    actions: votes.map(({ action }) => action),
  }));
const sponsorRefusals = [
  'sponsorship_limit_reached',
  'sponsorship_unavailable',
];
const sent = (tx: SigningTransaction) =>
  tx.state === 'pending' ||
  tx.state === 'submitted' ||
  tx.state === 'confirmed';
const expired = (tx: SigningTransaction) => {
  const at = Date.parse(tx.expiresAt);
  return tx.state === 'expired' || !Number.isFinite(at) || at <= Date.now();
};

/**
 * A DRep vote signed away from the browser wallet: 1694.io sponsors and keeps
 * the transaction, Cardano Signer or a cardano-cli witness proves the DRep
 * key, and the server sends it only once every signature checks out.
 * Self-paid fees and donations need a wallet, so this path is sponsored only.
 */
export function DrepOfflineSigning({
  credential,
  votes,
  onBack,
  onSent,
}: {
  credential: string;
  votes: OfflineVote[];
  onBack: () => void;
  onSent: (transactions: SigningTransaction[]) => void;
}) {
  const t = useTranslations('votingCenter.offlineSigning');
  const [batch, setBatch] = useState<SigningBatch>();
  const [failed, setFailed] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const reported = useRef(false);
  const input = JSON.stringify(votes);

  useEffect(() => {
    const controller = new AbortController();
    const chosen = JSON.parse(input) as OfflineVote[];
    (async () => {
      const fee = { mode: 'sponsored' as const };
      const plan = await planRoleBallot(
        { credential, fee, votes: chosen },
        controller.signal,
      );
      const planned = plan.groups.flatMap((group) => group.votes);
      const { data } = await axios.post<Batch>(
        `${base}/build`,
        {
          credential,
          fee,
          votes: chosen.map((vote) => ({
            ...vote,
            survey:
              planned.find((item) => item.action === vote.action)?.survey ??
              null,
          })),
          groups: plan.groups.map((group) =>
            group.votes.map((vote) => vote.action),
          ),
        },
        { signal: controller.signal },
      );
      setBatch({ id: data.batchId, transactions: data.transactions });
    })().catch((error: unknown) => {
      if (controller.signal.aborted) return;
      setFailed(String(errorCode(error) ?? 'build_failed'));
    });
    return () => controller.abort();
  }, [credential, input, attempt]);

  async function refresh(id: string) {
    const { data } = await axios.get<Batch>(`${base}/batches/${id}`);
    setBatch({ id, transactions: data.transactions });
    return data.transactions;
  }

  const actions: SigningActions = {
    async verify(id, txHash, proof) {
      try {
        await axios.post(`${base}/${txHash}/signature`, {
          ...proof,
          credential,
        });
      } catch (error) {
        throw new Error(String(errorCode(error) ?? 'signature_refused'));
      }
      await refresh(id);
    },
    async send(id) {
      let refused: unknown;
      try {
        await sendSignedBatch(`${base}/batches/${id}`);
      } catch (error) {
        refused = error;
      }
      const transactions = await refresh(id).catch((error: unknown) => {
        throw refused ?? error;
      });
      if (transactions.length && transactions.every(sent)) {
        if (!reported.current) {
          reported.current = true;
          onSent(transactions);
        }
        return;
      }
      if (refused instanceof Error && refused.message === 'send_unknown')
        throw refused;
      const code = refused ? errorCode(refused) : undefined;
      throw new Error(String(code ?? 'send_unconfirmed'));
    },
  };

  const rebuild = () => {
    setBatch(undefined);
    setFailed(undefined);
    setAttempt((n) => n + 1);
  };
  let load: SigningLoad = { state: 'loading' };
  if (failed && !sponsorRefusals.includes(failed))
    load = { state: 'failed', retry: rebuild };
  else if (batch) load = { state: 'loaded', batch };
  // The server never broadcasts an expired transaction; only a rebuild can help.
  const stale =
    !!batch?.transactions.length &&
    !batch.transactions.every(sent) &&
    batch.transactions.some(expired);

  return (
    <div className="gap-space-3 flex min-w-0 flex-col items-start">
      <p>{t('intro')}</p>
      {failed && sponsorRefusals.includes(failed) ? (
        <Alert kind="warning" title={t('sponsorRefused')}>
          {t('sponsorRefusedBody')}
        </Alert>
      ) : (
        <div className="w-full min-w-0">
          <RoleSigning title={t('title')} load={load} actions={actions} />
        </div>
      )}
      {stale && (
        <Button variant="secondary" onClick={rebuild}>
          {t('rebuild')}
        </Button>
      )}
      <Button variant="text" onClick={onBack}>
        {t('back')}
      </Button>
    </div>
  );
}
