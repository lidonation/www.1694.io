'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { readGovernanceIdentity } from '@/auth/governanceSession';
import { Icon } from '@/components/ui/Icon';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Field } from '@/components/ui/Field';
import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
} from '@ui-sdk/react/accordion';
import { useAdaFormatter } from '@/components/formatting/Values';
import { CONFIGURED_NETWORK, CONFIGURED_NETWORK_ID } from '@/constants';
import { collectBallotWitnesses } from '@/lib/cardano/ballotSigning';
import { browserWallets } from '@/lib/cardano/browserWallets';
import {
  checkVotingFees,
  donationLovelace,
  DRAFT_REVIEW_MS,
  errorCode,
  MAX_WALLET_UTXOS,
  submitSignedVotingFees,
  type FeeState,
  type FeeSelection,
  type FeeFallback,
} from '@/lib/cardano/votingCenterFees';
import { lovelaceAsAda } from '@/lib/votingCenter';
import {
  readVoteReceipt,
  writeVoteReceipt,
  VOTE_RECEIPT_EXPIRY_MS,
} from '@/lib/votingCenterVoteReceipt';
import type { CardanoApiWallet } from '@/models/wallet';
import type { QueueAction } from '@/services/requests/votingCenter';
import {
  buildDrepBallot,
  type BallotBuildGroup,
} from '@/services/requests/votingCenterBatch';
import {
  removeBallotVote,
  readBallot,
  type BallotEntry,
} from '@/services/requests/votingCenterBallot';
import { ballotKey } from './useBallot';
import { BallotTransaction } from './BallotTransaction';
import { votingCenterKey } from './useVotingCenter';
import { useSignerSession } from './useSignerSession';
import { DrepOfflineSigning, type OfflineVote } from './DrepOfflineSigning';

import { getDrepQueue } from '@/services/requests/votingCenter';
import { pendingVotes } from './pendingVotes';
import { batchProgressKey } from './BatchTransactions';
import {
  writeBatchReceipt,
  type BatchOutcome as Outcome,
  type BatchProgress,
} from '@/lib/votingCenterBatchReceipt';

type Phase = 'building' | 'checking' | 'signing' | 'sending';
type Step = 'ballot' | 'fee' | 'gift' | 'wallet' | 'review';
const DONATIONS = ['2', '5', '10'];
type Review = Awaited<ReturnType<typeof buildDrepBallot>> & {
  wallet: CardanoApiWallet;
  snapshot: string;
  builtAt: number;
};
const votesOf = (entries: BallotEntry[]) =>
  entries.map(({ action, choice, rationale, includeSurvey }) => ({
    action,
    choice,
    rationale,
    includeSurvey,
  }));
const snapshot = (entries: BallotEntry[]) =>
  JSON.stringify(
    votesOf(entries).sort((a, b) => a.action.localeCompare(b.action)),
  );

export function DrepBatch({
  credential,
  actions,
  ballotEntries,
  disabled = false,
}: {
  credential: string;
  actions: QueueAction[];
  ballotEntries: BallotEntry[];
  disabled?: boolean;
}) {
  const t = useTranslations('votingCenter');
  const fees = useTranslations('votingFees');
  const ada = useAdaFormatter();
  const [step, setStep] = useState<Step>('ballot');
  const [amount, setAmount] = useState('');
  const triggers = useRef(new Map<Step, HTMLButtonElement>());
  const tracker = useRef<HTMLDivElement>(null);
  const shown = useRef<string>(undefined);
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [walletId, setWalletId] = useState('');
  const [selection, setSelection] = useState<FeeSelection>({
    mode: 'sponsored',
  });
  const [fallback, setFallback] = useState<FeeFallback>();
  const [review, setReview] = useState<Review>();
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);
  const [phase, setPhase] = useState<Phase>();
  const [problem, setProblem] = useState<
    | 'failed'
    | 'changed'
    | 'wallet'
    | 'locked'
    | 'unsupported'
    | 'pending'
    | 'funding'
    | 'invalidDonation'
  >();
  const [removed, setRemoved] = useState<BallotEntry[]>([]);
  // Votes taken to Cardano Signer or cardano-cli; frozen so a ballot refresh cannot rebuild them.
  const [offline, setOffline] = useState<OfflineVote[]>();
  const signerSession = useSignerSession();
  const locked = useRef(false);
  const wallets = open ? browserWallets() : [];
  const scope = (actionRef: string) => ({
    credential,
    actionRef,
    network: CONFIGURED_NETWORK_ID,
  });
  const lockName = `1694.ballot:${CONFIGURED_NETWORK_ID}:${credential}`;
  const titles = new Map(
    actions.map(({ action, title }) => [action, title ?? t('review.untitled')]),
  );
  const activeVotes = async (entries: BallotEntry[]) => {
    // Never reintroduce an already-cast choice from a fresh server ballot.
    const queue = await client.fetchQuery({
      queryKey: votingCenterKey(credential, 'queue'),
      queryFn: ({ signal }) => getDrepQueue(signal),
      staleTime: 0,
      retry: false,
    });
    return pendingVotes(entries, queue.actions).filter(
      (entry) => !readVoteReceipt(scope(entry.action)),
    );
  };

  const invalidate = async () => {
    await client.invalidateQueries({ queryKey: ballotKey(credential) });
    void client.invalidateQueries({
      queryKey: votingCenterKey(credential, 'queue'),
    });
  };
  const progressKey = batchProgressKey(credential);
  const setOutcome = (
    index: number,
    outcome: Outcome,
    block?: FeeState['block'],
  ) => {
    setOutcomes((previous) =>
      previous.map((state, i) => (i === index ? outcome : state)),
    );
    const progress = client.setQueryData<BatchProgress>(
      progressKey,
      (previous) =>
        previous && {
          ...previous,
          groups: previous.groups.map((group, i) =>
            i === index ? { ...group, outcome, block } : group,
          ),
        },
    );
    if (progress) writeBatchReceipt(CONFIGURED_NETWORK, credential, progress);
  };
  const matching = async (wallet: CardanoApiWallet) => {
    try {
      return (
        (await readGovernanceIdentity(wallet, 'drep')).credential === credential
      );
    } catch {
      return false;
    }
  };

  const exclusive = async (run: () => Promise<void>) => {
    if (locked.current) return;
    setProblem(undefined);
    if (!navigator.locks) {
      setProblem('unsupported');
      return;
    }
    locked.current = true;
    try {
      await navigator.locks.request(
        lockName,
        { ifAvailable: true },
        async (lock) => {
          if (!lock) {
            setProblem('locked');
            return;
          }
          await run();
        },
      );
    } catch (error) {
      const code = errorCode(error);
      if (
        code === 'sponsorship_limit_reached' ||
        code === 'sponsorship_unavailable'
      ) {
        setFallback(code);
        setSelection((value) => ({ ...value, mode: 'self-pay' }));
        setReview(undefined);
        setStep('fee');
      } else if (
        code === 'wallet_funding_insufficient' ||
        code === 'wallet_funding_required'
      ) {
        setProblem('funding');
      } else {
        setProblem('failed');
      }
    } finally {
      locked.current = false;
      setPhase(undefined);
    }
  };

  async function reconcile(entries: BallotEntry[]) {
    const byHash = new Map<string, ReturnType<typeof checkVotingFees>>();
    await Promise.allSettled(
      entries.map(async ({ action }) => {
        const receipt = readVoteReceipt(scope(action));
        if (!receipt) return;
        let status = byHash.get(receipt.hash);
        if (!status) {
          status = checkVotingFees(receipt.hash);
          byHash.set(receipt.hash, status);
        }
        const state = (await status).state;
        if (state === 'confirmed' && receipt.ballot)
          await removeBallotVote(credential, action, receipt.ballot);
        if (
          state === 'confirmed' ||
          state === 'rejected' ||
          state === 'expired' ||
          (state === 'draft' &&
            Date.now() - receipt.signedAt >= VOTE_RECEIPT_EXPIRY_MS)
        )
          writeVoteReceipt(scope(action), null);
      }),
    );
  }
  async function build(wallet: CardanoApiWallet, entries: BallotEntry[]) {
    const votes = await activeVotes(entries);
    if (!votes.length) {
      setReview(undefined);
      if (entries.some((entry) => entry.inBallot)) setProblem('pending');
      return;
    }
    let donation: string | undefined;
    try {
      if (selection.donationAda !== undefined)
        donation = donationLovelace(selection.donationAda);
    } catch {
      setProblem('invalidDonation');
      return;
    }
    setPhase('building');
    const funding = await (async () => {
      try {
        const [changeAddress, utxos] = await Promise.all([
          wallet.getChangeAddress(),
          wallet.getUtxos(),
        ]);
        return {
          changeAddress,
          utxos: (utxos ?? []).slice(0, MAX_WALLET_UTXOS),
        };
      } catch {
        return undefined;
      }
    })();
    const result = await buildDrepBallot(credential, votesOf(votes), {
      mode: selection.mode,
      donationLovelace: donation,
      wallet: funding,
    });
    setReview({
      ...result,
      wallet,
      snapshot: snapshot(votes),
      builtAt: Date.now(),
    });
    setOutcomes(result.groups.map(() => 'ready'));
  }
  const prepare = (id: string) =>
    exclusive(async () => {
      setPhase('building');
      const wallet = await window.cardano?.[id]?.enable({
        extensions: [{ cip: 95 }, { cip: 103 }],
      });
      if (!wallet || !(await matching(wallet))) {
        setProblem('wallet');
        return;
      }
      const current = await readBallot(credential);
      await reconcile(current.entries);
      const fresh = await readBallot(credential);
      client.setQueryData(ballotKey(credential), fresh);
      setRemoved(fresh.entries.filter((entry) => entry.removedReason));
      await build(wallet, fresh.entries);
    });

  async function monitor(group: BallotBuildGroup, index: number) {
    const deadline = Date.now() + VOTE_RECEIPT_EXPIRY_MS;
    const { txHash } = group.draft;
    while (Date.now() < deadline) {
      const status = await checkVotingFees(txHash).catch(() => undefined);
      if (status?.txHash === txHash) {
        if (status.state === 'confirmed') {
          setOutcome(index, 'confirmed', status.block);
          await Promise.allSettled(
            group.votes.map((vote) =>
              removeBallotVote(credential, vote.action, {
                ...vote,
                inBallot: true,
              }).then(() => writeVoteReceipt(scope(vote.action), null)),
            ),
          );
          void invalidate();
          return 'confirmed';
        }
        if (status.state === 'rejected' || status.state === 'expired') {
          for (const vote of group.votes)
            writeVoteReceipt(scope(vote.action), null);
          return status.state === 'expired' ? 'timedOut' : 'rejected';
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 2500));
    }
    // Unknown submission stays receipted; a lost response must not trigger a resend.
    return 'timedOut';
  }

  const sign = () =>
    exclusive(async () => {
      if (!review) return;
      setPhase('checking');
      if (!(await matching(review.wallet))) {
        setProblem('wallet');
        return;
      }
      const fresh = await readBallot(credential);
      client.setQueryData(ballotKey(credential), fresh);
      const remaining = await activeVotes(fresh.entries);
      if (
        snapshot(remaining) !== review.snapshot ||
        Date.now() - review.builtAt > DRAFT_REVIEW_MS
      ) {
        const reviewed = new Set(
          review.groups.flatMap((group) =>
            group.votes.map((vote) => vote.action),
          ),
        );
        setRemoved(
          fresh.entries.filter(
            (entry) => entry.removedReason && reviewed.has(entry.action),
          ),
        );
        setReview(undefined);
        setProblem('changed');
        await build(review.wallet, fresh.entries);
        return;
      }
      client.setQueryData<BatchProgress>(progressKey, {
        witnesses: 0,
        groups: review.groups.map(({ draft, votes }) => ({
          hash: draft.txHash,
          count: votes.length,
          outcome: 'ready',
        })),
      });
      setPhase('signing');
      // Let the browser render and announce the wallet instructions before opening it.
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => setTimeout(resolve, 0)),
      );
      const witnesses = await collectBallotWitnesses(
        review.wallet,
        review.groups.map(({ draft }) => draft.unsignedTx),
        (count) =>
          client.setQueryData<BatchProgress>(
            progressKey,
            (progress) => progress && { ...progress, witnesses: count },
          ),
      );
      setPhase('sending');
      witnesses.forEach((result, index) =>
        setOutcome(index, 'witness' in result ? 'signed' : result.outcome),
      );
      const tasks: Promise<Outcome>[] = [];
      for (const [index, group] of review.groups.entries()) {
        const result = witnesses[index];
        tasks.push(
          (async (): Promise<Outcome> => {
            if (!('witness' in result)) return result.outcome;
            if (group.waitsFor !== undefined) {
              setOutcome(index, 'held');
              if ((await tasks[group.waitsFor]) !== 'confirmed') {
                setOutcome(index, 'notSent');
                return 'notSent';
              }
            }
            const { txHash } = group.draft;
            for (const vote of group.votes)
              writeVoteReceipt(scope(vote.action), {
                hash: txHash,
                choice: vote.choice,
                survey: !!vote.survey,
                accepted: false,
                signedAt: Date.now(),
                ballot: { ...vote, inBallot: true },
              });
            // The request may reach the server even if this tab closes before the response.
            setOutcome(index, 'pending');
            const submission = await submitSignedVotingFees(
              group.draft,
              result.witness,
            );
            if (
              submission.status !== 'pending' &&
              submission.status !== 'submitted' &&
              submission.status !== 'confirmed'
            ) {
              for (const vote of group.votes)
                writeVoteReceipt(scope(vote.action), null);
              if (submission.status === 'offer-self-pay')
                setFallback(submission.code);
              const outcome =
                submission.status === 'rejected' ? 'rejected' : 'notSent';
              setOutcome(index, outcome);
              return outcome;
            }
            const outcome = await monitor(group, index);
            if (outcome !== 'confirmed') setOutcome(index, outcome);
            return outcome;
          })(),
        );
      }
      await Promise.all(tasks);
      void invalidate();
    });

  const sponsored =
    review?.groups.filter(({ draft }) => draft.mode === 'sponsored').length ??
    0;
  const prompts = review?.groups.length ?? 0;
  const bulk =
    prompts > 1 && typeof review?.wallet.cip103?.signTxs === 'function';
  const editable = !phase && problem !== 'locked' && problem !== 'unsupported';
  const probeLock = async () => {
    if (!navigator.locks) {
      setProblem('unsupported');
      return;
    }
    await navigator.locks
      .request(lockName, { ifAvailable: true }, (lock) => {
        setProblem(lock ? undefined : 'locked');
      })
      .catch(() => setProblem('unsupported'));
  };
  const ready = !!review && outcomes.every((outcome) => outcome === 'ready');
  const confirmed =
    !!review &&
    outcomes.length > 0 &&
    outcomes.every((outcome) => outcome === 'confirmed');
  const tracking = !!review && !ready;
  const current: Step = review && ready ? 'review' : step;
  const votes = ballotEntries.filter((entry) => entry.inBallot);
  let validAmount = false;
  try {
    donationLovelace(amount);
    validAmount = true;
  } catch {
    validAmount = false;
  }
  const order: Step[] = ['ballot', 'fee', 'gift', 'wallet', 'review'];
  const position = order.indexOf(current);
  const go = (next: Step) => {
    if (!editable) return;
    setReview(undefined);
    setProblem(undefined);
    setStep(next);
  };
  const donate = (donationAda?: string) => {
    setSelection((value) => ({ ...value, donationAda }));
    go('wallet');
  };
  useEffect(() => {
    const view = tracking ? 'tracking' : current;
    const previous = shown.current;
    shown.current = open ? view : undefined;
    // Opening keeps the dialog title focused; only later step changes move focus.
    if (!open || previous === undefined || previous === view) return;
    if (tracking) tracker.current?.focus();
    else triggers.current.get(current)?.focus();
  }, [current, open, tracking]);
  const selfPaid = review?.groups
    .filter(({ draft }) => draft.mode === 'self-pay')
    .reduce((sum, { draft }) => sum + BigInt(draft.feeLovelace), BigInt(0));
  let total: bigint | undefined;
  if (review && selfPaid !== undefined) {
    total = selfPaid;
    try {
      if (selection.donationAda !== undefined)
        total += BigInt(donationLovelace(selection.donationAda));
    } catch {
      total = undefined;
    }
  }
  const walletOptions = wallets.map(([id, wallet]) => ({
    id,
    label: wallets.some(
      ([other, item]) => other !== id && item.name === wallet.name,
    )
      ? `${wallet.name} (${id})`
      : wallet.name,
  }));
  const groupsView = review && (
    <div className="flex min-w-0 flex-col gap-3">
      {ready && (
        <p className="text-text-secondary">
          {t(bulk ? 'batch.onePrompt' : 'batch.separatePrompts', {
            count: prompts,
          })}
        </p>
      )}
      {ready && sponsored > 0 && (
        <p>
          {t('batch.sponsoredUsage', {
            used: sponsored,
            remaining: review.remaining,
          })}
        </p>
      )}
      {fallback && <p role="alert">{t('batch.problem.selfPay')}</p>}
      {review.groups.map((group, index) => (
        <BallotTransaction
          key={group.draft.txHash}
          group={group}
          index={index}
          total={prompts}
          titles={titles}
          review={{
            confirmed: outcomes[index] === 'confirmed',
            details: (
              <>
                <div className="type-caption text-text-secondary flex flex-wrap gap-x-3 gap-y-1">
                  <span>{t(`batch.paymentLabel.${group.draft.mode}`)}</span>
                  <span>
                    {t('batch.fee', {
                      fee: ada(
                        lovelaceAsAda(group.draft.feeLovelace),
                        'signing',
                      ),
                    })}
                  </span>
                </div>
                {group.waitsFor !== undefined &&
                  outcomes[index] !== 'confirmed' && (
                    <p className="type-caption text-text-secondary">
                      {t('batch.waitsFor', {
                        index: index + 1,
                        parent: group.waitsFor + 1,
                      })}
                    </p>
                  )}
                <p
                  role="status"
                  className={
                    outcomes[index] === 'confirmed'
                      ? 'type-label text-status-success flex items-center gap-1.5'
                      : 'type-label'
                  }
                >
                  {outcomes[index] === 'confirmed' && (
                    <Icon name="check" size={16} />
                  )}
                  {t(`batch.outcome.${outcomes[index]}`)}
                </p>
              </>
            ),
          }}
          renderControls={(_, index) => {
            const vote = group.votes[index];
            return (
              <div className="type-caption text-text-secondary">
                <div>
                  {vote.survey
                    ? t('batch.surveyAnswer', {
                        choice: t(`choice.${vote.choice}`),
                        source: t(`batch.source.${vote.survey.source}`),
                      })
                    : t('batch.noSurvey')}
                </div>
                {vote.rationale && (
                  <div>{t('batch.anchor', { url: vote.rationale.url })}</div>
                )}
              </div>
            );
          }}
        />
      ))}
    </div>
  );
  const steps: {
    id: Step;
    label: string;
    summary: string;
    content: ReactNode;
  }[] = [
    {
      id: 'ballot',
      label: t('ballot.title'),
      summary: t('batch.selected', { count: votes.length }),
      content: (
        <>
          <p className="type-caption text-text-secondary">
            {t('batch.selected', { count: votes.length })}
          </p>
          <ul className="flex min-w-0 flex-col gap-2">
            {votes.map((entry) => (
              <li
                key={entry.action}
                className="border-border-subtle rounded-medium flex min-w-0 flex-col gap-1 border p-3"
              >
                <span className="flex items-start justify-between gap-3">
                  <span className="type-label min-w-0 wrap-anywhere">
                    {titles.get(entry.action) ?? entry.action}
                  </span>
                  <span className="type-label shrink-0">
                    {t(`choice.${entry.choice}`)}
                  </span>
                </span>
                <span className="type-caption text-text-secondary">
                  {t(entry.rationale ? 'batch.anchored' : 'batch.noAnchor')}
                  {entry.includeSurvey ? ` · ${t('batch.includeSurvey')}` : ''}
                </span>
              </li>
            ))}
          </ul>
          <Button
            type="button"
            disabled={!editable || !votes.length}
            onClick={() => go('fee')}
          >
            {t('batch.continue')}
          </Button>
        </>
      ),
    },
    {
      id: 'fee',
      label: fees('title'),
      summary: fees(selection.mode === 'sponsored' ? 'sponsored' : 'selfPay'),
      content: (
        <>
          {fallback && <p role="status">{fees(fallback)}</p>}
          <div className="flex flex-wrap gap-2">
            {(['sponsored', 'self-pay'] as const).map((mode) => (
              <Button
                key={mode}
                type="button"
                variant="secondary"
                aria-pressed={selection.mode === mode}
                disabled={!editable || (mode === 'sponsored' && !!fallback)}
                onClick={() => {
                  setSelection((value) => ({ ...value, mode }));
                  go('gift');
                }}
              >
                {fees(mode === 'sponsored' ? 'sponsored' : 'selfPay')}
              </Button>
            ))}
          </div>
        </>
      ),
    },
    {
      id: 'gift',
      label: fees('donate'),
      summary:
        selection.donationAda === undefined
          ? t('batch.noDonation')
          : `${selection.donationAda} ADA`,
      content: (
        <>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              aria-pressed={selection.donationAda === undefined}
              disabled={!editable}
              onClick={() => donate(undefined)}
            >
              {t('batch.noDonation')}
            </Button>
            {DONATIONS.map((value) => (
              <Button
                key={value}
                type="button"
                variant="secondary"
                aria-pressed={selection.donationAda === value}
                disabled={!editable}
                onClick={() => donate(value)}
              >
                {`${value} ADA`}
              </Button>
            ))}
          </div>
          <Field
            label={fees('amount')}
            inputMode="decimal"
            value={amount}
            disabled={!editable}
            onChange={(event) => setAmount(event.target.value)}
            error={amount && !validAmount ? fees('invalidDonation') : undefined}
          />
          <Button
            type="button"
            variant="secondary"
            disabled={!editable || !validAmount}
            onClick={() => donate(amount)}
          >
            {t('batch.useAmount')}
          </Button>
        </>
      ),
    },
    {
      id: 'wallet',
      label: t('batch.wallet'),
      summary: walletOptions.find(({ id }) => id === walletId)?.label ?? '',
      content: (
        <>
          {selection.mode === 'sponsored' &&
          selection.donationAda === undefined ? (
            <div className="flex flex-col items-start gap-2">
              <p>
                {t(
                  signerSession
                    ? 'offlineSigning.signerSession'
                    : 'offlineSigning.optionHint',
                )}
              </p>
              <Button
                type="button"
                variant="secondary"
                disabled={!editable || !votes.length}
                onClick={() => {
                  setProblem(undefined);
                  setOffline(votesOf(votes));
                }}
              >
                {t('offlineSigning.option')}
              </Button>
            </div>
          ) : (
            signerSession && <p>{t('offlineSigning.sponsoredOnly')}</p>
          )}
          {wallets.length > 0 ? (
            <>
              <p>{t('batch.chooseWallet')}</p>
              <div className="flex flex-wrap gap-2">
                {walletOptions.map(({ id, label }) => (
                  <Button
                    key={id}
                    type="button"
                    variant="secondary"
                    aria-pressed={walletId === id}
                    disabled={!editable}
                    onClick={() => {
                      setWalletId(id);
                      void prepare(id);
                    }}
                  >
                    {label}
                  </Button>
                ))}
              </div>
            </>
          ) : (
            <p>{t('batch.noWallet')}</p>
          )}
        </>
      ),
    },
    {
      id: 'review',
      label: t('batch.review'),
      summary: '',
      content: (
        <>
          {groupsView}
          {total !== undefined && (
            <p className="type-label">
              {t('batch.total', {
                amount: ada(lovelaceAsAda(total.toString()), 'signing'),
              })}
            </p>
          )}
          <Button disabled={!editable} onClick={() => void sign()}>
            {t('batch.signAll')}
          </Button>
        </>
      ),
    },
  ];
  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (locked.current && phase !== 'sending') return;
        setOpen(next);
        if (!next) setOffline(undefined);
        if (!next && confirmed) {
          setReview(undefined);
          setStep('ballot');
        }
        if (next && !locked.current) void probeLock();
      }}
      dismissible={!phase || phase === 'sending'}
      hideCloseButton={!!phase && phase !== 'sending'}
      size="preferences"
      focusTitle
      title={t('ballot.signReview')}
      actions={
        tracking ? (
          <div className="flex flex-wrap gap-2">
            {confirmed ? (
              <Button
                onClick={() => {
                  setOpen(false);
                  setReview(undefined);
                  setStep('ballot');
                }}
              >
                {t('batch.done')}
              </Button>
            ) : (
              <Button
                disabled={!editable}
                variant="secondary"
                onClick={() => {
                  setReview(undefined);
                  setProblem(undefined);
                  setStep('fee');
                  if (fallback)
                    setSelection((value) => ({ ...value, mode: 'self-pay' }));
                }}
              >
                {t('batch.reviewUnsent')}
              </Button>
            )}
          </div>
        ) : undefined
      }
      trigger={
        ballotEntries.length ? (
          <Button variant="primary" disabled={disabled && !review}>
            {t('ballot.signReview')}
          </Button>
        ) : undefined
      }
    >
      <div className="flex min-w-0 flex-col gap-4 wrap-anywhere">
        <p
          role="status"
          className={phase ? 'type-label flex items-center gap-3' : 'sr-only'}
        >
          {phase && (
            <span
              aria-hidden="true"
              className="text-action-primary size-5 rounded-full border-2 border-t-transparent motion-safe:animate-spin"
            />
          )}
          {phase ? t(`batch.phase.${phase}`) : ''}
        </p>
        {removed.map((entry) => (
          <p key={entry.action}>
            {t('ballot.left', {
              action: titles.get(entry.action) ?? entry.action,
              reason: t(`ballot.reason.${entry.removedReason}`),
            })}
          </p>
        ))}
        {problem && (
          <p role="alert">
            {problem === 'invalidDonation'
              ? t('vote.donationMinimum')
              : t(`batch.problem.${problem}`)}
          </p>
        )}
        {problem === 'locked' && (
          <Button variant="secondary" onClick={() => void probeLock()}>
            {t('failed.retry')}
          </Button>
        )}
        {offline ? (
          <DrepOfflineSigning
            credential={credential}
            votes={offline}
            onBack={() => setOffline(undefined)}
            onSent={() => void invalidate()}
          />
        ) : tracking ? (
          <div
            ref={tracker}
            tabIndex={-1}
            aria-label={t('batch.tracker.title')}
            className="outline-none"
          >
            {groupsView}
          </div>
        ) : (
          <>
            <p className="type-body-small text-text-secondary">
              {t('batch.hint')}
            </p>
            <Accordion
              value={[current]}
              collapsible={false}
              disabled={!editable}
              onValueChange={([next]) => {
                if (next && order.indexOf(next) < position) go(next);
              }}
            >
              {steps.map(({ id, label, summary, content }, index) => {
                const done = index < position;
                return (
                  <AccordionItem
                    key={id}
                    value={id}
                    disabled={index > position}
                    className="border-border-subtle border-t"
                  >
                    <AccordionHeader>
                      <AccordionTrigger
                        ref={(node) => {
                          if (node) triggers.current.set(id, node);
                          else triggers.current.delete(id);
                        }}
                        className="flex min-h-11 w-full items-center gap-3 py-3 text-start font-semibold focus-visible:outline"
                      >
                        <span
                          aria-hidden="true"
                          className={`grid size-8 shrink-0 place-items-center rounded-full ${
                            done
                              ? 'bg-status-success-bg text-status-success'
                              : current === id
                                ? 'bg-action-primary text-action-on-primary'
                                : 'bg-surface-sunken'
                          }`}
                        >
                          {done ? <Icon name="check" size={16} /> : index + 1}
                        </span>
                        <span className="min-w-0 flex-1 wrap-anywhere">
                          {label}
                        </span>
                        {done && summary && (
                          <span className="type-body-small text-text-secondary max-w-[45%] text-end font-normal wrap-anywhere">
                            {summary}
                          </span>
                        )}
                        <span
                          aria-hidden="true"
                          className={`flex shrink-0 transition-transform ${current === id ? 'rotate-180' : ''}`}
                        >
                          <Icon name="chevron-down" size={16} />
                        </span>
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
        )}
      </div>
    </Modal>
  );
}
