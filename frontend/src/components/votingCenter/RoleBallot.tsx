'use client';

import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { isAxiosError } from 'axios';
import type { GovernanceSession } from '@/auth/governanceSession';
import { VotingFeeChoice } from '@/components/governance/VotingFeeChoice';
import { useAdaFormatter } from '@/components/formatting/Values';
import {
  walletFeeChoice,
  errorCode,
  type FeeChoice,
  type FeeFallback,
  type FeeSelection,
} from '@/lib/cardano/votingCenterFees';
import { browserWallets } from '@/lib/cardano/browserWallets';
import type { CardanoApiWallet, CardanoBrowserWallet } from '@/models/wallet';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Link } from '@/components/ui/Link';
import { SelectButton } from '@/components/ui/SelectButton';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import { lovelaceAsAda } from '@/lib/votingCenter';
import axios from '@/services/axiosInstance';
import { choice, type Choice } from '@/services/requests/votingCenter';
import { RoleSigning } from './RoleSigning';
import type {
  SigningActions,
  SigningLoad,
  SigningTransaction,
} from './roleSigning.types';
import { votingCenterKey } from './useVotingCenter';

const base = '/voting-center/role-votes';
type Item = {
  action: string;
  type: string;
  title?: string | null;
  expiryEpoch: number;
};
type Batch = { batchId: string; transactions: SigningTransaction[] };
type Plan = {
  payerAddress?: string;
  fee: FeeChoice;
  groups: {
    votes: {
      action: string;
      survey?: { txHash: string; index: number; source: string } | null;
    }[];
    feeLovelace: string;
  }[];
};

type Sponsorship = { used: number; limit: number; available: boolean };

/** Why the sponsored choice is closed before any plan is tried, if it is. */
function sponsorshipFallback(
  sponsorship?: Sponsorship,
): FeeFallback | undefined {
  if (!sponsorship || sponsorship.available) return undefined;
  if (sponsorship.used >= sponsorship.limit) return 'sponsorship_limit_reached';
  return 'sponsorship_unavailable';
}

function useSigningLock(key: string | undefined) {
  const [lock, setLock] = useState<{ key: string; acquired: boolean }>();
  useEffect(() => {
    if (!key || !navigator.locks) return;
    const controller = new AbortController();
    let release: (() => void) | undefined;
    void navigator.locks
      .request(key, { ifAvailable: true }, (held) => {
        if (controller.signal.aborted) return;
        setLock({ key, acquired: Boolean(held) });
        if (held)
          return new Promise<void>((resolve) => {
            release = resolve;
          });
      })
      .catch(() => {
        if (!controller.signal.aborted) setLock({ key, acquired: false });
      });
    return () => {
      controller.abort();
      release?.();
    };
  }, [key]);
  const supported =
    typeof navigator !== 'undefined' && Boolean(navigator.locks);
  if (!supported || !key) return true;
  return lock?.key === key ? lock.acquired : undefined;
}

export function RoleBallot({
  session,
  actionRef,
}: {
  session: GovernanceSession;
  actionRef?: string;
}) {
  const t = useTranslations('votingCenter');
  const r = useTranslations('votingCenter.roleAccess');
  const s = useTranslations('votingCenter.roleSigning');
  const feeText = useTranslations('votingCenter.rolePayment');
  const ada = useAdaFormatter();
  const [selection, setSelection] = useState<FeeSelection>({
    mode: 'sponsored',
  });
  const [feeFallback, setFeeFallback] = useState<FeeFallback>();
  const [wallet, setWallet] = useState<CardanoApiWallet>();
  const [wallets, setWallets] = useState<CardanoBrowserWallet[]>();
  const [walletError, setWalletError] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const storageKey = `1694:role-batch:${session.role}:${session.credential}`;
  const [picked, setPicked] = useState<Record<string, Choice>>({});
  const [plan, setPlan] = useState<Plan>();
  const [batchId, setBatchId] = useState<string>();
  const lock = useSigningLock(
    batchId ? `1694:role-sign:${batchId}` : undefined,
  );
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const queryKey = votingCenterKey(session.credential, session.role);
  const sponsorship = useQuery({
    queryKey: [...queryKey, 'sponsorship'],
    queryFn: async () =>
      (await axios.get<Sponsorship>(`${base}/sponsorship`)).data,
  });
  const fallback = feeFallback ?? sponsorshipFallback(sponsorship.data);
  const mode = fallback && wallet ? 'self-pay' : selection.mode;
  const connectPaymentWallet = () => {
    setWalletError(false);
    setWallets(browserWallets().map(([, extension]) => extension));
  };
  async function connect(extension: CardanoBrowserWallet) {
    setConnecting(true);
    setWalletError(false);
    try {
      setWallet(await extension.enable());
      setWallets(undefined);
    } catch {
      setWalletError(true);
    } finally {
      setConnecting(false);
    }
  }
  const walletPicker = wallets && (
    <div className="space-y-2">
      {wallets.length === 0 && <p role="status">{t('vote.noWallet')}</p>}
      {wallets.map((extension, index) => (
        <Button
          key={`${extension.name}-${index}`}
          variant="secondary"
          disabled={connecting}
          onClick={() => void connect(extension)}
        >
          {extension.name}
        </Button>
      ))}
      {walletError && <p role="alert">{feeText('connectionFailed')}</p>}
    </div>
  );
  const queue = useQuery({
    queryKey: [...queryKey, 'queue'],
    queryFn: async () =>
      (await axios.get<{ actions: Item[] }>(`${base}/queue`)).data.actions,
  });
  const eligibility = useQuery({
    queryKey: [...queryKey, 'eligible', actionRef],
    enabled: Boolean(actionRef),
    queryFn: async () =>
      (
        await axios.get<{ eligible: boolean }>(
          `${base}/actions/${encodeURIComponent(actionRef!)}/eligibility`,
        )
      ).data.eligible,
  });
  const saved = useQuery({
    queryKey: [...queryKey, 'saved-batch'],
    queryFn: () => {
      try {
        return localStorage.getItem(storageKey);
      } catch {
        return null;
      }
    },
  });
  const batch = useQuery({
    queryKey: [...queryKey, 'batch', batchId],
    enabled: Boolean(batchId),
    queryFn: async () =>
      (await axios.get<Batch>(`${base}/batches/${batchId}`)).data,
    refetchInterval: (query) =>
      query.state.data?.transactions.some(
        (tx) => tx.state === 'pending' || tx.state === 'submitted',
      )
        ? 10_000
        : false,
  });
  const input = {
    credential: session.credential,
    votes: Object.entries(picked).map(([action, value]) => ({
      action,
      choice: value,
      rationale: null,
    })),
  };
  const actions: SigningActions = {
    connectPaymentWallet,
    signPayment: wallet
      ? (tx) => wallet.signTx(tx.file.envelope.cborHex, true)
      : undefined,
    async verify(_, txHash, proof) {
      try {
        await axios.post(`${base}/${txHash}/signature`, {
          ...proof,
          credential: session.credential,
        });
        await batch.refetch();
      } catch (error) {
        const code = isAxiosError<{ code?: string }>(error)
          ? error.response?.data?.code
          : undefined;
        throw new Error(code ?? 'signature_refused');
      }
    },
    async send(id) {
      const { data } = await axios.post<Batch>(`${base}/batches/${id}/send`);
      await batch.refetch();
      if (
        data.transactions.some(
          (tx) => tx.state !== 'submitted' && tx.state !== 'confirmed',
        )
      )
        throw new Error('send_unconfirmed');
    },
  };
  async function prepare() {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      if (!plan) {
        const fee = await walletFeeChoice(wallet, { ...selection, mode });
        const { data } = await axios.post<Omit<Plan, 'fee'>>(`${base}/plan`, {
          ...input,
          fee,
        });
        setPlan({ ...data, fee });
      } else {
        const { data } = await axios.post<Batch>(`${base}/build`, {
          ...input,
          fee: plan.fee,
          votes: input.votes.map((vote) => ({
            ...vote,
            survey:
              plan.groups
                .flatMap(({ votes }) => votes)
                .find(({ action }) => action === vote.action)?.survey ?? null,
          })),
          groups: plan.groups.map(({ votes }) =>
            votes.map(({ action }) => action),
          ),
        });
        try {
          localStorage.setItem(storageKey, data.batchId);
        } catch {
          /* the current tab can still open the batch */
        }
        setBatchId(data.batchId);
        void saved.refetch();
      }
    } catch (error) {
      const code = errorCode(error);
      if (
        mode === 'sponsored' &&
        (code === 'sponsorship_limit_reached' ||
          code === 'sponsorship_unavailable')
      ) {
        setFeeFallback(code);
        setPlan(undefined);
      } else setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  if (batchId) {
    let load: SigningLoad = { state: 'loading' };
    if (lock === false) load = { state: 'locked' };
    else if (lock === true) {
      if (batch.isError)
        load = { state: 'failed', retry: () => void batch.refetch() };
      else if (batch.data)
        load = {
          state: 'loaded',
          batch: {
            id: batchId,
            transactions: batch.data.transactions,
            reopened: saved.data === batchId,
          },
        };
    }
    return (
      <>
        <div className="base_container">
          <Button
            variant="text"
            onClick={() => {
              setBatchId(undefined);
              setPlan(undefined);
            }}
          >
            {r('back')}
          </Button>
        </div>
        {walletPicker && <div className="base_container">{walletPicker}</div>}
        <RoleSigning actions={actions} load={load} />
      </>
    );
  }
  const rows = actionRef
    ? queue.data?.filter((item) => item.action === actionRef)
    : queue.data;
  return (
    <section className="base_container py-space-6 grid gap-4">
      <h1 className="type-title-xl">{t('title')}</h1>
      {actionRef && eligibility.data === false && (
        <Alert kind="info" title={r('ineligible')}>
          {r('ineligibleBody')}
        </Alert>
      )}
      {(queue.isPending || (actionRef && eligibility.isPending)) && (
        <p role="status">{t('loading')}</p>
      )}
      {(queue.isError || eligibility.isError || failed) && (
        <Alert kind="danger" title={t('failed.title')}>
          {t('failed.body')}
        </Alert>
      )}
      {!rows?.length && queue.isSuccess && !actionRef && (
        <p>{t('empty.title')}</p>
      )}
      {!actionRef && saved.data && (
        <div>
          <Button variant="secondary" onClick={() => setBatchId(saved.data!)}>
            {s('reopened')}
          </Button>
        </div>
      )}
      <ul className="grid gap-3">
        {(!actionRef || eligibility.data === true) &&
          rows?.map((row) => {
            const id = canonicalGovernanceActionId(row.action);
            return (
              <li
                key={row.action}
                className="border-border-subtle rounded-medium flex flex-wrap items-center justify-between gap-3 border p-3"
              >
                <div className="min-w-0 wrap-anywhere">
                  {id && !actionRef ? (
                    <Link href={`/voting-center/actions/${id}`}>
                      {row.title ?? row.action}
                    </Link>
                  ) : (
                    (row.title ?? row.action)
                  )}
                </div>
                <SelectButton
                  label={r('voteFor', { action: row.title ?? row.action })}
                  value={picked[row.action] ?? 'none'}
                  disabled={busy || Boolean(plan)}
                  options={[
                    { value: 'none', label: r('noChoice') },
                    ...choice.options.map((value) => ({
                      value,
                      label: t(`choice.${value}`),
                    })),
                  ]}
                  onValueChange={(value) => {
                    setPicked((previous) => {
                      const next = { ...previous };
                      const option = choice.safeParse(value);
                      if (option.success) next[row.action] = option.data;
                      else delete next[row.action];
                      return next;
                    });
                  }}
                />
              </li>
            );
          })}
      </ul>
      {Object.keys(picked).length > 0 && (
        <>
          <VotingFeeChoice
            value={{ ...selection, mode }}
            fallback={fallback}
            disabled={busy || Boolean(plan)}
            onChange={setSelection}
            walletRequirement={
              !wallet
                ? {
                    reason: feeText('walletRequired'),
                    connect: (
                      <Button
                        variant="secondary"
                        onClick={connectPaymentWallet}
                      >
                        {feeText('connect')}
                      </Button>
                    ),
                  }
                : undefined
            }
          />
          {walletPicker}
          {sponsorship.data?.available && (
            <p>
              {feeText('sponsoredCount', {
                next: sponsorship.data.used + 1,
                limit: sponsorship.data.limit,
              })}
            </p>
          )}
        </>
      )}
      {plan && (
        <div className="grid gap-2">
          {plan.groups.map((group, i) => (
            <p key={group.votes[0].action}>
              {t('ballot.transaction', {
                index: i + 1,
                total: plan.groups.length,
              })}{' '}
              · {group.votes.length}
              {plan.fee.mode === 'self-pay' && plan.payerAddress && (
                <span className="block wrap-anywhere">
                  {feeText('estimate', {
                    amount: ada(lovelaceAsAda(group.feeLovelace), 'list'),
                    address: plan.payerAddress,
                  })}
                </span>
              )}
            </p>
          ))}
        </div>
      )}
      {Object.keys(picked).length > 0 && (
        <div className="flex flex-wrap gap-2">
          <Button
            pending={busy}
            disabled={connecting || (!wallet && Boolean(fallback))}
            onClick={() => void prepare()}
          >
            {plan ? s('title') : r('review')}
          </Button>
          {plan && (
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => setPlan(undefined)}
            >
              {r('back')}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
