'use client';

import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { isAxiosError } from 'axios';
import { z } from 'zod';
import type { GovernanceSession } from '@/auth/governanceSession';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Link } from '@/components/ui/Link';
import { Modal } from '@/components/ui/Modal';
import { SelectButton } from '@/components/ui/SelectButton';
import { useAdaFormatter } from '@/components/formatting/Values';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import {
  walletFeeChoice,
  errorCode,
  type FeeFallback,
  type FeeSelection,
} from '@/lib/cardano/votingCenterFees';
import { VotingFeeChoice } from '@/components/governance/VotingFeeChoice';
import { browserWallets } from '@/lib/cardano/browserWallets';
import type { CardanoApiWallet, CardanoBrowserWallet } from '@/models/wallet';
import { lovelaceAsAda } from '@/lib/votingCenter';
import axios from '@/services/axiosInstance';
import { choice } from '@/services/requests/votingCenter';
import {
  readBallot,
  type BallotRole,
} from '@/services/requests/votingCenterBallot';
import {
  planRoleBallot,
  roleBallotInput,
} from '@/services/requests/roleVotePlan';
import { usePoolSurveyMissing } from './ActionSentiment';
import { PoolReadQueue } from './PoolReadQueue';
import { RoleSigning } from './RoleSigning';
import { useStickyAside } from '@/hooks/useStickyAside';
import { BallotTransaction } from './BallotTransaction';
import { VotingCenterCrumbs } from './DrepQueue';
import { useBallot } from './useBallot';
import type {
  SigningActions,
  SigningLoad,
  SigningTransaction,
} from './roleSigning.types';
import { votingCenterKey } from './useVotingCenter';
import './ballot.css';

const base = '/voting-center/role-votes';
const recoverableBatches = z.object({
  batches: z.array(
    z.object({
      batchId: z.uuid(),
      transactionCount: z.number().int().positive(),
    }),
  ),
});
type Item = {
  action: string;
  type: string;
  title?: string | null;
  expiryEpoch: number;
};
type Batch = { batchId: string; transactions: SigningTransaction[] };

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
  onRead,
}: {
  onRead?: () => void;
  session: GovernanceSession;
  actionRef?: string;
}) {
  const t = useTranslations('votingCenter');
  const r = useTranslations('votingCenter.roleAccess');
  const s = useTranslations('votingCenter.roleSigning');
  const ada = useAdaFormatter();
  const feeText = useTranslations('votingCenter.rolePayment');
  const [feeSelection, setFeeSelection] = useState<FeeSelection>({
    mode: 'sponsored',
  });
  const [feeFallback, setFeeFallback] = useState<FeeFallback>();
  const [wallet, setWallet] = useState<CardanoApiWallet>();
  const [wallets, setWallets] = useState<CardanoBrowserWallet[]>();
  const [walletError, setWalletError] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [walletVersion, setWalletVersion] = useState(0);
  const role = session.role as BallotRole;
  const poolSurveyMissing = usePoolSurveyMissing(
    session.credential,
    role === 'spo' ? actionRef : undefined,
  );
  const [readView, setReadView] = useState(true);
  const canRead = (role === 'spo' || role === 'committee') && !actionRef;
  const editing = !canRead || !readView;
  const ballot = useBallot(session.credential, role);
  const votes = ballot.entries.filter((entry) => entry.inBallot);
  const input = roleBallotInput(session.credential, ballot.entries);
  const storageKey = `1694:role-batch:${session.role}:${session.credential}`;
  const [selection, setSelection] = useState<{
    id: string;
    reopened: boolean;
  }>();
  const batchId = selection?.id;
  const column = useStickyAside(editing && !actionRef && !batchId);
  const lock = useSigningLock(
    batchId ? `1694:role-sign:${batchId}` : undefined,
  );
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [problem, setProblem] = useState<'failed' | 'changed'>();
  const [open, setOpen] = useState(false);
  const dock = useRef<HTMLDivElement>(null);
  const queryKey = votingCenterKey(session.credential, session.role);
  const sponsorship = useQuery({
    queryKey: [...queryKey, 'sponsorship'],
    queryFn: async () =>
      (await axios.get<Sponsorship>(`${base}/sponsorship`)).data,
  });
  const fallback = feeFallback ?? sponsorshipFallback(sponsorship.data);
  const mode = fallback && wallet ? 'self-pay' : feeSelection.mode;
  const connectPaymentWallet = () => {
    setWalletError(false);
    setWallets(browserWallets().map(([, extension]) => extension));
  };
  async function connect(extension: CardanoBrowserWallet) {
    setConnecting(true);
    setWalletError(false);
    try {
      setWallet(await extension.enable());
      setWalletVersion((version) => version + 1);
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
    enabled: editing,
    retry: false,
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
    retry: false,
  });
  const plan = useQuery({
    queryKey: [...queryKey, 'plan', input, feeSelection, mode, walletVersion],
    queryFn: async ({ signal }) => {
      const fee = await walletFeeChoice(wallet, { ...feeSelection, mode });
      const result = await planRoleBallot({ ...input, fee }, signal);
      return { ...result, fee };
    },
    enabled:
      editing &&
      !(mode === 'self-pay' && !wallet) &&
      !ballot.isError &&
      !ballot.isPending &&
      !ballot.saving &&
      votes.length > 0 &&
      !batchId,
    retry: false,
    staleTime: 10_000,
  });
  // Keep the rejection visible when connecting a wallet changes the plan key.
  const planError = errorCode(plan.error);
  if (
    mode === 'sponsored' &&
    planError !== feeFallback &&
    (planError === 'sponsorship_limit_reached' ||
      planError === 'sponsorship_unavailable')
  ) {
    setFeeFallback(planError);
  }
  const saved = useQuery({
    queryKey: [...queryKey, 'saved-batch'],
    enabled: role === 'drep',
    queryFn: () => {
      try {
        return localStorage.getItem(storageKey);
      } catch {
        return null;
      }
    },
  });
  const recovery = useQuery({
    queryKey: [...queryKey, 'recoverable-batches'],
    enabled: role !== 'drep' && !batchId && editing,
    queryFn: async ({ signal }) => {
      const { data } = await axios.get(`${base}/batches`, { signal });
      return recoverableBatches.parse(data).batches;
    },
    retry: false,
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
    retry: false,
  });
  useEffect(() => {
    const element = dock.current;
    if (!editing || !element || !votes.length || batchId) return;
    const page = element.closest<HTMLElement>('[data-ballot-page]');
    const measure = () =>
      page?.style.setProperty(
        '--ballot-dock-height',
        `${element.getBoundingClientRect().height}px`,
      );
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
      page?.style.removeProperty('--ballot-dock-height');
    };
  }, [editing, votes.length, batchId]);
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
  function reopen(id: string) {
    if (!inFlight.current) setSelection({ id, reopened: true });
  }
  async function prepare() {
    if (
      inFlight.current ||
      !plan.data ||
      plan.isFetching ||
      plan.isError ||
      ballot.saving ||
      ballot.saveError ||
      ballot.isError ||
      problem === 'changed'
    )
      return;
    inFlight.current = true;
    setBusy(true);
    setProblem(undefined);
    try {
      const current = await readBallot(session.credential, undefined, role);
      if (
        JSON.stringify(roleBallotInput(session.credential, current.entries)) !==
        JSON.stringify(input)
      ) {
        await ballot.refetch();
        setProblem('changed');
        return;
      }
      const { data } = await axios.post<Batch>(`${base}/build`, {
        ...input,
        fee: plan.data.fee,
        votes: input.votes.map((vote) => ({
          ...vote,
          survey:
            plan.data.groups
              .flatMap((group) => group.votes)
              .find((item) => item.action === vote.action)?.survey ?? null,
        })),
        groups: plan.data.groups.map((group) =>
          group.votes.map((vote) => vote.action),
        ),
      });
      if (role === 'drep') {
        try {
          localStorage.setItem(storageKey, data.batchId);
        } catch {
          /* The open tab still retains the batch. */
        }
        void saved.refetch();
      }
      setSelection({ id: data.batchId, reopened: false });
      setOpen(false);
    } catch (error) {
      const code = errorCode(error);
      if (
        mode === 'sponsored' &&
        (code === 'sponsorship_limit_reached' ||
          code === 'sponsorship_unavailable')
      )
        setFeeFallback(code);
      const changed = [
        'vote_survey_changed',
        'role_vote_plan_changed',
      ].includes(String(errorCode(error)));
      setProblem(changed ? 'changed' : 'failed');
    } finally {
      setBusy(false);
      inFlight.current = false;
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
            reopened: selection.reopened,
          },
        };
    }
    return (
      <>
        <div className="base_container">
          <Button
            variant="text"
            onClick={() => {
              setSelection(undefined);
              setProblem(undefined);
            }}
          >
            {r('back')}
          </Button>
        </div>
        {walletPicker}
        <RoleSigning actions={actions} load={load} />
      </>
    );
  }
  const rows = actionRef
    ? queue.data?.filter((item) => item.action === actionRef)
    : queue.data;
  const groups = plan.data?.groups;
  const reviewedVotes = groups?.flatMap((group) => group.votes);
  const actionEntry = votes.find((entry) => entry.action === actionRef);
  const actionPlan = reviewedVotes?.find((vote) => vote.action === actionRef);
  const showNoSurvey =
    poolSurveyMissing &&
    eligibility.isSuccess &&
    eligibility.data &&
    ballot.isSuccess &&
    problem !== 'changed' &&
    (!actionEntry ||
      (plan.isSuccess &&
        !plan.isFetching &&
        actionPlan?.surveyStatus === 'unavailable'));
  const titles = new Map(
    queue.data?.map((item) => [item.action, item.title ?? item.action]),
  );
  const changing = busy || ballot.saving;
  const canSign =
    !connecting &&
    !(mode === 'self-pay' && !wallet) &&
    !changing &&
    !ballot.saveError &&
    !ballot.isError &&
    !plan.isFetching &&
    !plan.isError &&
    Boolean(groups) &&
    votes.length > 0;
  const controls = (action: string) => {
    const entry = votes.find((item) => item.action === action);
    if (!entry) return null;
    const reviewed = reviewedVotes?.find((item) => item.action === action);
    const noSurveyCopy =
      action === actionRef && poolSurveyMissing
        ? 'roleBallot.voteWithoutSurvey'
        : 'roleBallot.surveyUnavailable';
    const missingSurvey =
      reviewed?.surveyStatus === 'opted_out'
        ? 'roleBallot.surveyOptedOut'
        : noSurveyCopy;
    const unavailableForPool =
      role === 'spo' &&
      plan.isSuccess &&
      reviewed?.surveyStatus === 'unavailable';
    return (
      <>
        {!unavailableForPool && (
          <Checkbox
            label={t('batch.includeSurvey')}
            checked={entry.includeSurvey}
            disabled={changing}
            onCheckedChange={(includeSurvey) =>
              ballot.save({ action, value: { ...entry, includeSurvey } })
            }
          />
        )}
        {reviewed && !plan.isFetching && (
          <p className="type-caption text-text-secondary">
            {reviewed.survey ? (
              <>
                {t('batch.surveyAnswer', {
                  choice: t(`choice.${entry.choice}`),
                  source: t(`batch.source.${reviewed.survey.source}`),
                })}
                <br />
                {t('review.surveyId', {
                  id: `${reviewed.survey.txHash}#${reviewed.survey.index}`,
                })}
              </>
            ) : (
              t(missingSurvey)
            )}
          </p>
        )}
        <Button
          variant="text"
          disabled={changing}
          onClick={() => ballot.remove({ action, value: entry })}
        >
          {t('ballot.remove')}
        </Button>
      </>
    );
  };
  const renderBody = () => {
    if (ballot.isPending) return <p role="status">{t('ballot.loading')}</p>;
    if (ballot.isError)
      return (
        <>
          <p role="alert">{t('ballot.loadFailed')}</p>
          <Button variant="secondary" onClick={() => void ballot.refetch()}>
            {t('failed.retry')}
          </Button>
        </>
      );
    if (!votes.length) return <p>{t('ballot.empty')}</p>;
    return (
      <>
        <VotingFeeChoice
          value={{ ...feeSelection, mode }}
          fallback={fallback}
          disabled={busy || connecting}
          onChange={setFeeSelection}
          walletRequirement={
            !wallet
              ? {
                  reason: feeText('walletRequired'),
                  connect: (
                    <Button variant="secondary" onClick={connectPaymentWallet}>
                      {feeText('connect')}
                    </Button>
                  ),
                }
              : undefined
          }
        />
        {walletPicker}

        {groups?.map((group, i) => (
          <BallotTransaction
            key={group.votes[0].action}
            group={group}
            index={i}
            total={groups.length}
            estimated={plan.isFetching}
            titles={titles}
            renderControls={controls}
          />
        ))}
        {!groups &&
          votes.map((entry) => (
            <div key={entry.action} className="grid gap-2">
              <p>
                {titles.get(entry.action) ?? entry.action} ·{' '}
                {t(`choice.${entry.choice}`)}
              </p>
              {controls(entry.action)}
            </div>
          ))}
        {plan.isFetching && <p role="status">{t('ballot.planning')}</p>}
        {plan.isError && (
          <>
            <p role="alert">{t('ballot.planFailed')}</p>
            <Button variant="secondary" onClick={() => void plan.refetch()}>
              {t('failed.retry')}
            </Button>
          </>
        )}
        {groups && (
          <>
            <p>
              {t('ballot.summary', {
                votes: votes.length,
                transactions: groups.length,
              })}
            </p>
            <p>
              {t('batch.fee', {
                fee: ada(
                  lovelaceAsAda(
                    groups
                      .reduce(
                        (sum, group) => sum + BigInt(group.feeLovelace),
                        BigInt(0),
                      )
                      .toString(),
                  ),
                  'list',
                ),
              })}
            </p>
          </>
        )}
        {mode === 'sponsored' && (
          <p className="type-caption text-text-secondary">{t('ballot.fee')}</p>
        )}
        {mode === 'self-pay' && plan.data?.payerAddress && (
          <p className="wrap-anywhere">
            {feeText('estimate', {
              amount: ada(
                lovelaceAsAda(
                  (groups ?? [])
                    .reduce(
                      (sum, group) => sum + BigInt(group.feeLovelace),
                      BigInt(0),
                    )
                    .toString(),
                ),
                'list',
              ),
              address: plan.data.payerAddress,
            })}
          </p>
        )}
        {problem && <p role="alert">{t(`batch.problem.${problem}`)}</p>}
        {problem === 'changed' ? (
          <Button
            disabled={changing || plan.isFetching}
            onClick={() => {
              void plan.refetch().then((result) => {
                if (result.isSuccess) setProblem(undefined);
              });
            }}
          >
            {r('review')}
          </Button>
        ) : (
          <Button
            pending={busy}
            disabled={!canSign}
            onClick={() => void prepare()}
          >
            {s('title')}
          </Button>
        )}
      </>
    );
  };
  const renderNotices = () =>
    ballot.entries
      .filter((entry) => entry.removedReason)
      .map((entry) => (
        <p role="status" key={entry.action}>
          {t('ballot.left', {
            action: titles.get(entry.action) ?? entry.action,
            reason: t(`ballot.reason.${entry.removedReason!}`),
          })}
        </p>
      ));
  const saveError = ballot.saveError && (
    <p role="alert">
      {t('ballot.saveFailed')}{' '}
      <Button variant="text" disabled={changing} onClick={ballot.retrySave}>
        {t('failed.retry')}
      </Button>
    </p>
  );
  const content = (
    <div className="grid min-w-0 gap-4 wrap-anywhere">
      {renderBody()}
      {renderNotices()}
      {saveError}
    </div>
  );
  const viewControls = canRead && (
    <div className="flex flex-wrap gap-2">
      {readView ? (
        <Button onClick={() => setReadView(false)}>{t('read.edit')}</Button>
      ) : (
        <Button
          variant="secondary"
          disabled={changing || connecting}
          onClick={() => setReadView(true)}
        >
          {t('read.view')}
        </Button>
      )}
    </div>
  );
  if (!editing) {
    return (
      <section className="base_container py-space-6 grid gap-4">
        <VotingCenterCrumbs />
        <h1 className="type-title-xl">{t('title')}</h1>
        {viewControls}
        <PoolReadQueue
          credential={session.credential}
          entries={ballot.entries}
          role={role}
        />
      </section>
    );
  }
  return (
    <section
      className="base_container ballot-page py-space-6 grid gap-4"
      data-ballot-page
    >
      <VotingCenterCrumbs />
      <h1 className="type-title-xl">{t('title')}</h1>
      {viewControls}
      {onRead && (
        <div>
          <Button
            variant="secondary"
            disabled={changing || connecting}
            onClick={onRead}
          >
            {t('read.view')}
          </Button>
        </div>
      )}
      <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1fr)_432px]">
        <div className="grid min-w-0 content-start gap-4">
          {actionRef && eligibility.data === false && (
            <Alert kind="info" title={r('ineligible')}>
              {r('ineligibleBody')}
            </Alert>
          )}
          {(queue.isPending || (actionRef && eligibility.isPending)) && (
            <p role="status">{t('loading')}</p>
          )}
          {(queue.isError || eligibility.isError) && (
            <>
              <Alert kind="danger" title={t('failed.title')}>
                {t('failed.body')}
              </Alert>
              <Button
                variant="secondary"
                onClick={() => {
                  void queue.refetch();
                  if (actionRef) void eligibility.refetch();
                }}
              >
                {t('failed.retry')}
              </Button>
            </>
          )}
          {!rows?.length && queue.isSuccess && !actionRef && (
            <p>{t('empty.title')}</p>
          )}
          {role === 'drep' && saved.data && (
            <div>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => {
                  if (saved.data) reopen(saved.data);
                }}
              >
                {s('reopened')}
              </Button>
            </div>
          )}
          {role !== 'drep' && recovery.isPending && (
            <p role="status">{s('loading')}</p>
          )}
          {role !== 'drep' && recovery.isError && (
            <Alert kind="warning" title={s('failed')}>
              <Button variant="text" onClick={() => void recovery.refetch()}>
                {s('retry')}
              </Button>
            </Alert>
          )}
          {role !== 'drep' &&
            recovery.isSuccess &&
            recovery.data.map((item, index) => (
              <div key={item.batchId}>
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() => reopen(item.batchId)}
                >
                  {s('resumeBatch', {
                    number: index + 1,
                    count: item.transactionCount,
                  })}
                </Button>
              </div>
            ))}
          <ul className="grid min-w-0 gap-3">
            {(!actionRef || eligibility.data === true) &&
              rows?.map((row) => {
                const id = canonicalGovernanceActionId(row.action);
                const entry = ballot.entries.find(
                  (item) => item.action === row.action,
                );
                return (
                  <li
                    key={row.action}
                    className="border-border-subtle rounded-medium flex min-w-0 flex-wrap items-center justify-between gap-3 border p-4"
                  >
                    <div className="min-w-0 flex-1 wrap-anywhere">
                      {id && !actionRef ? (
                        <Link href={`/voting-center/actions/${id}`}>
                          {row.title ?? row.action}
                        </Link>
                      ) : (
                        (row.title ?? row.action)
                      )}
                      <p className="type-caption text-text-secondary">
                        {t('roleBallot.closesEpoch', {
                          epoch: row.expiryEpoch,
                        })}
                      </p>
                      {entry?.inBallot && (
                        <p className="type-caption">{t('ballot.inBallot')}</p>
                      )}
                    </div>
                    <SelectButton
                      label={r('voteFor', {
                        action: row.title ?? row.action,
                      })}
                      value={entry?.choice ?? 'none'}
                      disabled={changing || ballot.isPending || ballot.isError}
                      options={[
                        { value: 'none', label: r('noChoice') },
                        ...choice.options.map((value) => ({
                          value,
                          label: t(`choice.${value}`),
                        })),
                      ]}
                      onValueChange={(value) => {
                        const option = choice.safeParse(value);
                        if (option.success)
                          ballot.save({
                            action: row.action,
                            value: {
                              choice: option.data,
                              rationale: entry?.rationale ?? null,
                              includeSurvey: entry?.includeSurvey ?? true,
                              inBallot: true,
                            },
                          });
                        else if (entry)
                          ballot.remove({ action: row.action, value: entry });
                      }}
                    />
                    {entry && !entry.inBallot && (
                      <Button
                        variant="secondary"
                        disabled={changing || ballot.isError}
                        onClick={() =>
                          ballot.save({
                            action: row.action,
                            value: { ...entry, inBallot: true },
                          })
                        }
                      >
                        {t('ballot.add')}
                      </Button>
                    )}
                    {showNoSurvey && (
                      <p className="type-body-small text-text-secondary basis-full">
                        {t('roleBallot.voteWithoutSurvey')}
                      </p>
                    )}
                  </li>
                );
              })}
          </ul>
        </div>
        <div
          className={
            !actionRef ? 'ballot-layout-queue' : 'ballot-layout-detail'
          }
        >
          {!actionRef && (
            <aside
              ref={column}
              aria-label={t('ballot.title')}
              className="ballot-column border-border-subtle bg-surface-raised rounded-large flex-col gap-4 border p-5"
            >
              <h2 className="type-title-md">{t('ballot.title')}</h2>
              {content}
            </aside>
          )}
          {(votes.length > 0 || open) && (
            <div
              className="ballot-dock border-border-subtle bg-surface-raised fixed inset-x-0 bottom-0 z-30 flex flex-wrap items-center justify-between gap-3 border-t p-4"
              ref={dock}
            >
              <span className="type-body-strong">
                {t('ballot.summary', {
                  votes: votes.length,
                  transactions: groups?.length ?? 0,
                })}
              </span>
              <Modal
                size="ballot"
                focusTitle
                title={t('ballot.title')}
                open={open}
                onOpenChange={setOpen}
                trigger={
                  <Button variant="secondary" aria-expanded={open}>
                    {t('ballot.review')}
                  </Button>
                }
              >
                {content}
              </Modal>
            </div>
          )}
          {!votes.length && !open && (
            <div className="ballot-empty-notices">
              {renderNotices()}
              {saveError}
              {ballot.isPending && <p role="status">{t('ballot.loading')}</p>}
              {ballot.isError ? (
                <>
                  <p role="alert">{t('ballot.loadFailed')}</p>
                  <Button
                    variant="secondary"
                    onClick={() => void ballot.refetch()}
                  >
                    {t('failed.retry')}
                  </Button>
                </>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
