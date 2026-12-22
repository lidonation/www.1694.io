'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { isAxiosError } from 'axios';
import { z } from 'zod';
import type { GovernanceSession } from '@/auth/governanceSession';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Field } from '@/components/ui/Field';
import { Link } from '@/components/ui/Link';
import { Modal } from '@/components/ui/Modal';
import { SelectButton } from '@/components/ui/SelectButton';
import { SigningBallot } from './BallotChoiceControls';
import { SentVotesNotice } from './SentVotesNotice';
import { useAdaFormatter } from '@/components/formatting/Values';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import { actionTypes } from '@/lib/governanceActionParams';
import { actionTypeKeys } from '@/components/governance/actionPresentation';
import { CONFIGURED_NETWORK_ID } from '@/constants';
import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
} from '@ui-sdk/react/accordion';
import {
  DONATION_PRESETS_ADA,
  isValidDonation,
  walletFeeChoice,
  errorCode,
  type FeeFallback,
  type FeeSelection,
} from '@/lib/cardano/votingCenterFees';
import { addressBech32ToHex, addressHexToBech32 } from '@/lib/cardano/address';
import { browserWallets } from '@/lib/cardano/browserWallets';
import type { CardanoApiWallet, CardanoBrowserWallet } from '@/models/wallet';
import { lovelaceAsAda } from '@/lib/votingCenter';
import axios from '@/services/axiosInstance';

import {
  readBallot,
  type BallotRole,
} from '@/services/requests/votingCenterBallot';
import {
  planRoleBallot,
  roleBallotInput,
} from '@/services/requests/roleVotePlan';
import { ActionSentiment, usePoolSurveyMissing } from './ActionSentiment';
import { getGovernanceActionDetail } from '@/services/requests/governanceActions';
import { PoolReadQueue } from './PoolReadQueue';
import { RoleSigning } from './RoleSigning';
import { everyState, sendSignedBatch } from './sendSignedBatch';
import { RationaleDraftPage } from './RationaleDraftPage';
import { StepMarker, type StepMarkerState } from './StepMarker';
import { BallotTransaction } from './BallotTransaction';
import { DrepQueue, VotingCenterCrumbs } from './DrepQueue';
import { ballotKey as ballotQueryKey, useBallot } from './useBallot';
import type {
  SigningActions,
  SigningLoad,
  SigningTransaction,
} from './roleSigning.types';
import { votingCenterKey } from './useVotingCenter';
import './ballot.css';

const base = '/voting-center/role-votes';
type Step = 'ballot' | 'fee' | 'wallet' | 'gift' | 'prepare';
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
  rationale = false,
  onRead,
}: {
  onRead?: () => void;
  session: GovernanceSession;
  actionRef?: string;
  rationale?: boolean;
}) {
  const t = useTranslations('votingCenter');
  const r = useTranslations('votingCenter.roleAccess');
  const s = useTranslations('votingCenter.roleSigning');
  const ada = useAdaFormatter();
  const feeText = useTranslations('votingCenter.rolePayment');
  const fees = useTranslations('votingFees');
  const [feeSelection, setFeeSelection] = useState<FeeSelection>({
    mode: 'sponsored',
  });
  const [feeFallback, setFeeFallback] = useState<FeeFallback>();
  const [wallet, setWallet] = useState<CardanoApiWallet>();
  const [offlineAddress, setOfflineAddress] = useState('');
  const [invalidOfflineAddress, setInvalidOfflineAddress] = useState(false);
  const [funding, setFunding] = useState<'browser' | 'offline'>('browser');
  const [paymentAddress, setPaymentAddress] = useState<string>();
  const [walletName, setWalletName] = useState('');
  const [step, setStep] = useState<Step>('ballot');
  const [amount, setAmount] = useState('');
  const [stepScope, setStepScope] = useState<HTMLElement | null>(null);
  const shown = useRef<Step>(undefined);
  const [reviewedBallot, setReviewedBallot] = useState<string>();
  const [wallets, setWallets] = useState<CardanoBrowserWallet[]>();
  const [walletError, setWalletError] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [walletVersion, setWalletVersion] = useState(0);
  const role = session.role as BallotRole;
  const inlineReview = !actionRef;
  const reviewId = useId();
  const rationaleIdRequested =
    rationale && role === 'committee' && Boolean(actionRef);
  const poolSurveyMissing = usePoolSurveyMissing(
    session.credential,
    role === 'spo' ? actionRef : undefined,
  );
  const [readView, setReadView] = useState(true);
  const canRead =
    (role === 'spo' || role === 'committee') && !actionRef && !onRead;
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
  // The batch just sent; the ballot shows its progress instead of a dead-end signing page.
  const [sentBatch, setSentBatch] = useState<string>();
  const queryClient = useQueryClient();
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
    enabled: !rationaleIdRequested,
    queryFn: async () =>
      (await axios.get<Sponsorship>(`${base}/sponsorship`)).data,
  });
  const fallback = feeFallback ?? sponsorshipFallback(sponsorship.data);
  const mode =
    fallback && wallet && funding === 'browser'
      ? 'self-pay'
      : feeSelection.mode;
  const useOffline = mode === 'self-pay' && funding === 'offline';
  const fundingMissing =
    mode === 'self-pay' && !(useOffline ? paymentAddress : wallet);
  // A sponsored plan the server will refuse is not tried; the fee step offers paying yourself.
  const sponsorBlocked = mode === 'sponsored' && Boolean(fallback);
  const connectPaymentWallet = () => {
    setWalletError(false);
    setWallets(browserWallets().map(([, extension]) => extension));
  };
  async function connect(extension: CardanoBrowserWallet) {
    setConnecting(true);
    setWalletError(false);
    try {
      setWallet(await extension.enable());
      setWalletName(extension.name);
      setWalletVersion((version) => version + 1);
      setWallets(undefined);
      return true;
    } catch {
      setWalletError(true);
      return false;
    } finally {
      setConnecting(false);
    }
  }
  const pickWallet = (onConnected?: () => void) =>
    wallets && (
      <div className="flex flex-col items-start gap-2">
        {wallets.length === 0 && (
          <p role="status">{feeText('noPaymentWallet')}</p>
        )}
        <div className="flex flex-wrap gap-2">
          {wallets.map((extension, index) => (
            <Button
              key={`${extension.name}-${index}`}
              variant="secondary"
              disabled={connecting}
              onClick={() =>
                void connect(extension).then(
                  (connected) => connected && onConnected?.(),
                )
              }
            >
              {extension.name}
            </Button>
          ))}
        </div>
        {walletError && <p role="alert">{feeText('connectionFailed')}</p>}
      </div>
    );
  const walletPicker = pickWallet();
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
  const rationaleId =
    rationale && role === 'committee' && actionRef
      ? canonicalGovernanceActionId(actionRef)
      : null;
  const rationaleAction = useQuery({
    queryKey: ['governance-action-detail', rationaleId],
    enabled: Boolean(rationaleId && eligibility.data),
    queryFn: () => getGovernanceActionDetail(rationaleId!),
    select: (result) => (result.kind === 'ok' ? result.data : null),
    retry: false,
  });
  const plan = useQuery({
    queryKey: [
      ...queryKey,
      'plan',
      input,
      feeSelection,
      mode,
      walletVersion,
      useOffline,
      paymentAddress,
    ],
    queryFn: async ({ signal }) => {
      const fee =
        useOffline && paymentAddress
          ? { mode: 'self-pay' as const, offlineAddress: paymentAddress }
          : await walletFeeChoice(wallet, { ...feeSelection, mode });
      const result = await planRoleBallot({ ...input, fee }, signal);
      return { ...result, fee };
    },
    enabled:
      editing &&
      !rationaleIdRequested &&
      !fundingMissing &&
      !sponsorBlocked &&
      !(mode === 'sponsored' && sponsorship.isPending) &&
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
    enabled: role !== 'drep' && !batchId && editing && !rationaleIdRequested,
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
  const sent = useQuery({
    queryKey: [...queryKey, 'batch', sentBatch],
    enabled: Boolean(sentBatch) && !batchId,
    queryFn: async () =>
      (await axios.get<Batch>(`${base}/batches/${sentBatch}`)).data,
    refetchInterval: (query) =>
      query.state.data?.transactions.some(
        (tx) => tx.state === 'pending' || tx.state === 'submitted',
      )
        ? 10_000
        : false,
    retry: false,
  });
  const sentSettled =
    sent.data?.transactions.every(
      (tx) => tx.state !== 'pending' && tx.state !== 'submitted',
    ) ?? false;
  useEffect(() => {
    // The notice promises the ballot catches up once the votes land on chain.
    if (!sentSettled) return;
    void queryClient.invalidateQueries({
      queryKey: ballotQueryKey(session.credential, role),
    });
  }, [sentSettled, queryClient, session.credential, role]);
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
    preferOfflinePayment: useOffline && !selection?.reopened,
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
      const data = await sendSignedBatch(`${base}/batches/${id}`);
      await batch.refetch();
      if (!everyState(data, ['submitted', 'confirmed']))
        // A pending transaction may still reach the chain, so it is not a failure.
        throw new Error(
          everyState(data, ['pending', 'submitted', 'confirmed'])
            ? 'send_unknown'
            : 'send_unconfirmed',
        );
      if (role === 'drep') {
        try {
          if (localStorage.getItem(storageKey) === id)
            localStorage.removeItem(storageKey);
        } catch {
          /* Nothing stored to clear. */
        }
        void saved.refetch();
      }
      // Seed the notice from the send response so it shows at once, even if the follow-up read fails.
      queryClient.setQueryData([...queryKey, 'batch', id], data);
      setSentBatch(id);
      setSelection(undefined);
      setProblem(undefined);
      void queryClient.invalidateQueries({
        queryKey: ballotQueryKey(session.credential, role),
      });
      void queryClient.invalidateQueries({
        predicate: ({ queryKey: key }) =>
          queryKey.every((part, i) => key[i] === part) &&
          key[queryKey.length] !== 'batch',
      });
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
  const order: Step[] = [
    'ballot',
    'fee',
    ...(feeSelection.mode === 'self-pay' ? (['wallet'] as const) : []),
    ...(!useOffline ? (['gift'] as const) : []),
    'prepare',
  ];
  const ballotKey = inlineReview
    ? JSON.stringify(input.votes)
    : votes
        .map((entry) => entry.action)
        .sort()
        .join(' ');
  let current: Step = order.includes(step) ? step : 'fee';
  // Changes to the reviewed ballot must be reviewed again before signing.
  if (current !== 'ballot' && reviewedBallot !== ballotKey) current = 'ballot';
  // A refused sponsorship sends the walkthrough back to the fee choice.
  else if (fallback && mode === 'sponsored' && order.indexOf(current) > 1)
    current = 'fee';
  const position = order.indexOf(current);
  useEffect(() => {
    const previous = shown.current;
    shown.current = current;
    if (previous === undefined || previous === current || !stepScope) return;
    // Follow the step only from inside the walkthrough or a closed panel, never from the queue.
    const active = document.activeElement;
    if (active && active !== document.body && !stepScope.contains(active))
      return;
    stepScope
      .querySelector<HTMLElement>(`[data-step-trigger="${current}"]`)
      ?.focus();
  }, [current, stepScope]);
  if (rationale && role === 'committee' && actionRef) {
    const id = rationaleId;
    const row = queue.data?.find((item) => item.action === actionRef);
    const href = `/voting-center/actions/${id}`;
    if (
      id &&
      row &&
      eligibility.isSuccess &&
      eligibility.data &&
      ballot.isSuccess &&
      ballot.entries.some(
        (entry) => entry.action === actionRef && entry.inBallot,
      )
    ) {
      return (
        <section className="base_container py-space-6">
          <RationaleDraftPage
            scope={{
              actionRef,
              credential: session.credential,
              network: CONFIGURED_NETWORK_ID,
              role: 'committee',
            }}
            action={{
              action: actionRef,
              title: rationaleAction.data?.title ?? row.title ?? null,
              type:
                actionTypes.find(
                  (type) =>
                    actionTypeKeys[type] === row.type || type === row.type,
                ) ?? null,
            }}
            backHref={href}
          />
          <ActionSentiment
            action={actionRef}
            role="committee"
            credential={session.credential}
          />
        </section>
      );
    }
    return (
      <section className="base_container py-space-6 grid gap-3">
        <h1 className="type-title-xl">{t('title')}</h1>
        {queue.isPending || eligibility.isPending || ballot.isPending ? (
          <p role="status">{t('loading')}</p>
        ) : queue.isError || eligibility.isError || ballot.isError ? (
          <Alert kind="danger" title={t('failed.title')}>
            {t('failed.body')}
          </Alert>
        ) : eligibility.data === false ? (
          <Alert kind="info" title={r('ineligible')}>
            {r('ineligibleBody')}
          </Alert>
        ) : null}
        {id && <Link href={href}>{t('rationale.back')}</Link>}
      </section>
    );
  }
  if (batchId) {
    let load: SigningLoad = { state: 'loading' };
    if (lock === false) load = { state: 'locked' };
    else if (lock === true) {
      // A failed re-read keeps the loaded batch, and with it the send's outcome.
      if (batch.data)
        load = {
          state: 'loaded',
          batch: {
            id: batchId,
            transactions: batch.data.transactions,
            reopened: selection.reopened,
          },
        };
      else if (batch.isError)
        load = { state: 'failed', retry: () => void batch.refetch() };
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
    !fundingMissing &&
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
        {inlineReview && (
          <>
            <SelectButton
              label={r('voteFor', { action: titles.get(action) ?? action })}
              value={entry.choice}
              disabled={changing}
              options={(['yes', 'no', 'abstain'] as const).map((value) => ({
                value,
                label: t(`choice.${value}`),
              }))}
              onValueChange={(choice) => {
                if (choice !== 'yes' && choice !== 'no' && choice !== 'abstain')
                  return;
                ballot.save({ action, value: { ...entry, choice } });
              }}
            />
            <p className="type-caption text-text-secondary">
              {t(entry.rationale ? 'batch.anchored' : 'batch.noAnchor')}
            </p>
          </>
        )}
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
  const go = (next: Step, from?: HTMLElement | null) => {
    const scope = from?.closest<HTMLElement>('[data-role-steps]');
    if (scope) setStepScope(scope);
    setProblem((value) => (value === 'changed' ? value : undefined));
    setStep(next);
  };
  const validAmount = isValidDonation(amount);
  const totalFee = (groups ?? [])
    .reduce((sum, group) => sum + BigInt(group.feeLovelace), BigInt(0))
    .toString();
  const donate = (donationAda: string | undefined, from: HTMLElement) => {
    setFeeSelection((value) => ({ ...value, donationAda }));
    go('prepare', from);
  };
  const choiceButton = (
    pressed: boolean,
    label: string,
    onClick: (target: HTMLElement) => void,
    disabled = false,
  ) => (
    <Button
      type="button"
      variant="secondary"
      aria-pressed={pressed}
      disabled={disabled || busy || connecting}
      onClick={(event) => onClick(event.currentTarget)}
    >
      {label}
    </Button>
  );
  const continueFromBallot = (target: HTMLElement) => {
    setReviewedBallot(ballotKey);
    go('fee', target);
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
    const items: {
      id: Step;
      label: string;
      summary?: string;
      content: ReactNode;
    }[] = [
      {
        id: 'ballot',
        label: t('ballot.title'),
        summary: groups
          ? t('ballot.summary', {
              votes: votes.length,
              transactions: groups.length,
            })
          : undefined,
        content: (
          <>
            {groups?.map((group, i) => (
              <BallotTransaction
                key={group.votes[0].action}
                group={group}
                index={i}
                total={groups.length}
                estimated={plan.isFetching}
                editable={inlineReview}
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
            {!inlineReview && (
              <div>
                <Button
                  type="button"
                  disabled={changing}
                  onClick={(event) => continueFromBallot(event.currentTarget)}
                >
                  {t('roleBallot.steps.continue')}
                </Button>
              </div>
            )}
          </>
        ),
      },
      {
        id: 'fee',
        label: fees('title'),
        summary: fees(mode === 'sponsored' ? 'sponsored' : 'selfPay'),
        content: (
          <>
            {fallback && <p role="status">{fees(fallback)}</p>}
            {!wallet && (
              <p className="type-body-small text-text-secondary">
                {t('roleBallot.steps.feeWallet')}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {choiceButton(
                mode === 'sponsored',
                fees('sponsored'),
                (target) => {
                  setFeeSelection((value) => ({ ...value, mode: 'sponsored' }));
                  go('gift', target);
                },
                Boolean(fallback),
              )}
              {choiceButton(mode === 'self-pay', fees('selfPay'), (target) => {
                setFeeSelection((value) => ({ ...value, mode: 'self-pay' }));
                if (!wallet) connectPaymentWallet();
                go('wallet', target);
              })}
            </div>
          </>
        ),
      },
      {
        id: 'wallet',
        label: t('roleBallot.steps.wallet'),
        summary: useOffline ? feeText('offline') : walletName,
        content: (
          <>
            <p>{t('roleBallot.steps.walletBody')}</p>
            <div className="flex flex-wrap gap-2">
              {choiceButton(!useOffline, feeText('browser'), () => {
                setFunding('browser');
                setPaymentAddress(undefined);
                if (!wallet) connectPaymentWallet();
              })}
              {choiceButton(useOffline, feeText('offline'), () => {
                setFunding('offline');
                setWallets(undefined);
                setFeeSelection({ mode: 'self-pay' });
              })}
            </div>
            {useOffline ? (
              <>
                <Field
                  label={feeText('address')}
                  description={feeText('addressHelp')}
                  dir="ltr"
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={200}
                  value={offlineAddress}
                  error={
                    invalidOfflineAddress ||
                    planError === 'invalid_payment_address'
                      ? feeText('invalidAddress')
                      : undefined
                  }
                  onChange={(event) => {
                    setOfflineAddress(event.currentTarget.value);
                    setInvalidOfflineAddress(false);
                    setPaymentAddress(undefined);
                  }}
                />
                <div>
                  <Button
                    disabled={changing || !offlineAddress.trim()}
                    onClick={(event) => {
                      const address = offlineAddress.trim().toLowerCase();
                      try {
                        if (!/^addr(_test)?1/.test(address)) throw new Error();
                        const hex = addressBech32ToHex(address);
                        const header = Number.parseInt(hex.slice(0, 2), 16);
                        if (
                          ![0, 2, 4, 6].includes(header >> 4) ||
                          (Number.isFinite(CONFIGURED_NETWORK_ID) &&
                            (header & 15) !== CONFIGURED_NETWORK_ID) ||
                          addressHexToBech32(hex) !== address
                        )
                          throw new Error();
                      } catch {
                        setInvalidOfflineAddress(true);
                        return;
                      }
                      setInvalidOfflineAddress(false);
                      setPaymentAddress(address);
                      go('prepare', event.currentTarget);
                    }}
                  >
                    {feeText('useAddress')}
                  </Button>
                </div>
              </>
            ) : wallet && !wallets ? (
              <div className="flex flex-wrap gap-2">
                {choiceButton(true, walletName, (target) => go('gift', target))}
                <Button
                  type="button"
                  variant="text"
                  disabled={busy || connecting}
                  onClick={connectPaymentWallet}
                >
                  {t('roleBallot.steps.otherWallet')}
                </Button>
              </div>
            ) : (
              pickWallet(() => go('gift'))
            )}
          </>
        ),
      },
      {
        id: 'gift',
        label: fees('donate'),
        summary:
          feeSelection.donationAda === undefined
            ? t('roleBallot.steps.noDonation')
            : `${feeSelection.donationAda} ADA`,
        content: (
          <>
            <div className="flex flex-wrap gap-2">
              {choiceButton(
                feeSelection.donationAda === undefined,
                t('roleBallot.steps.noDonation'),
                (target) => donate(undefined, target),
              )}
              {DONATION_PRESETS_ADA.map((value) => (
                <span key={value}>
                  {choiceButton(
                    feeSelection.donationAda === value,
                    `${value} ADA`,
                    (target) => donate(value, target),
                    !wallet,
                  )}
                </span>
              ))}
            </div>
            <Field
              label={fees('amount')}
              inputMode="decimal"
              value={amount}
              disabled={!wallet || busy}
              onChange={(event) => setAmount(event.target.value)}
              error={
                amount && !validAmount ? fees('invalidDonation') : undefined
              }
            />
            <div>
              <Button
                type="button"
                variant="secondary"
                disabled={!wallet || !validAmount || busy}
                onClick={(event) => donate(amount, event.currentTarget)}
              >
                {t('roleBallot.steps.useAmount')}
              </Button>
            </div>
            {!wallet && (
              <div className="flex flex-col items-start gap-2">
                <p>{t('roleBallot.steps.donationWallet')}</p>
                {wallets ? (
                  pickWallet()
                ) : (
                  <Button variant="secondary" onClick={connectPaymentWallet}>
                    {feeText('connect')}
                  </Button>
                )}
              </div>
            )}
          </>
        ),
      },
      {
        id: 'prepare',
        label: t('roleBallot.steps.prepare'),
        content: (
          <>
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
                    fee: ada(lovelaceAsAda(totalFee), 'list'),
                  })}
                </p>
              </>
            )}
            {mode === 'sponsored' && (
              <p className="type-caption text-text-secondary">
                {t('ballot.fee')}
              </p>
            )}
            {mode === 'self-pay' && plan.data?.payerAddress && (
              <p className="wrap-anywhere">
                {feeText(useOffline ? 'offlineEstimate' : 'estimate', {
                  amount: ada(lovelaceAsAda(totalFee), 'list'),
                  address: plan.data.payerAddress,
                })}
              </p>
            )}
            <p className="type-body-small text-text-secondary">
              {t('roleBallot.steps.expiry')}
            </p>
            {problem === 'changed' ? (
              <div>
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
              </div>
            ) : (
              <div>
                <Button
                  pending={busy}
                  disabled={!canSign}
                  onClick={() => void prepare()}
                >
                  {s('title')}
                </Button>
              </div>
            )}
          </>
        ),
      },
    ];
    const shownItems = items.filter((item) => order.includes(item.id));
    return (
      <>
        <p className="type-body-small text-text-secondary">
          {t('roleBallot.steps.hint')}
        </p>
        {plan.isFetching && <p role="status">{t('ballot.planning')}</p>}
        {plan.isError && !sponsorBlocked && (
          <>
            <p role="alert">
              {useOffline && planError === 'invalid_payment_address'
                ? feeText('invalidAddress')
                : useOffline && planError === 'wallet_funding_insufficient'
                  ? feeText('unfundedAddress')
                  : t('ballot.planFailed')}
            </p>
            <div>
              <Button variant="secondary" onClick={() => void plan.refetch()}>
                {t('failed.retry')}
              </Button>
            </div>
          </>
        )}
        {problem && <p role="alert">{t(`batch.problem.${problem}`)}</p>}
        <Accordion
          data-role-steps=""
          value={[current]}
          collapsible={false}
          disabled={busy}
          onValueChange={([next]) => {
            if (next && order.indexOf(next as Step) < position)
              go(next as Step);
          }}
        >
          {shownItems.map(({ id, label, summary, content }, index) => {
            const done = index < position;
            let marker: StepMarkerState = 'upcoming';
            if (done) marker = 'done';
            else if (index === position) marker = 'current';
            return (
              <AccordionItem
                key={id}
                value={id}
                disabled={index > position}
                className="border-border-subtle border-t"
              >
                <AccordionHeader>
                  <AccordionTrigger
                    data-step-trigger={id}
                    className="flex min-h-11 w-full items-center gap-3 py-3 text-start font-semibold focus-visible:outline"
                  >
                    <StepMarker state={marker} number={index + 1} />
                    <span className="min-w-0 flex-1 wrap-anywhere">
                      {label}
                    </span>
                    {done && summary && (
                      <span className="type-body-small text-text-secondary max-w-[45%] text-end font-normal wrap-anywhere">
                        {summary}
                      </span>
                    )}
                  </AccordionTrigger>
                </AccordionHeader>
                <AccordionPanel>
                  {current === id && (
                    <div className="flex min-w-0 flex-col gap-4 pt-1 pb-5">
                      {content}
                    </div>
                  )}
                </AccordionPanel>
              </AccordionItem>
            );
          })}
        </Accordion>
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
    <div
      className="grid min-w-0 gap-4 wrap-anywhere"
      data-role-steps={inlineReview ? '' : undefined}
    >
      {inlineReview && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id={`${reviewId}-title`} className="type-title-md">
            {t('builder')}
          </h2>
          {votes.length > 0 && current === 'ballot' && (
            <Button
              type="button"
              disabled={changing || connecting || ballot.isError}
              onClick={(event) => continueFromBallot(event.currentTarget)}
            >
              {t('ballot.signReview')}
            </Button>
          )}
        </div>
      )}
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
          onClick={() => {
            setOpen(false);
            setReadView(true);
          }}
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
      <div
        className={
          inlineReview
            ? 'flex flex-wrap items-center justify-between gap-3'
            : 'contents'
        }
      >
        <h1 className="type-title-xl">{t('title')}</h1>
        {inlineReview && onRead && (
          <Button
            variant="secondary"
            disabled={changing || connecting}
            onClick={onRead}
          >
            {t('read.view')}
          </Button>
        )}
      </div>
      {viewControls}
      {onRead && !inlineReview && (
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
      {inlineReview && (
        <>
          <div className="justify-self-end">
            <Button
              aria-controls={reviewId}
              aria-expanded={open}
              onClick={() => setOpen(!open)}
            >
              {r('review')} ({votes.length}){' '}
              <span aria-hidden="true">{open ? '▴' : '▾'}</span>
            </Button>
          </div>
          <div id={reviewId} hidden={!open}>
            <section
              aria-labelledby={`${reviewId}-title`}
              data-ballot-builder=""
              className="border-border-subtle bg-surface-raised rounded-large min-w-0 border p-5"
            >
              {content}
            </section>
          </div>
          {!open && (
            <>
              {renderNotices()}
              {saveError}
              {ballot.isError && <p role="alert">{t('ballot.loadFailed')}</p>}
            </>
          )}
        </>
      )}
      <div className="grid min-w-0 content-start gap-4">
        {sentBatch && sent.data && (
          <SentVotesNotice
            transactions={sent.data.transactions}
            onDismiss={() => setSentBatch(undefined)}
          />
        )}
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
        {rows?.length &&
        queue.isSuccess &&
        (!actionRef || eligibility.data === true) ? (
          <SigningBallot.Provider value={ballot}>
            <DrepQueue
              session={session}
              signing={{
                role,
                actions: rows,
                locked: changing,
                detail: !!actionRef,
              }}
            />
            {showNoSurvey && (
              <p className="type-body-small text-text-secondary">
                {t('roleBallot.voteWithoutSurvey')}
              </p>
            )}
          </SigningBallot.Provider>
        ) : null}
      </div>
      {actionRef && (
        <div className="ballot-layout-detail">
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
      )}
    </section>
  );
}
