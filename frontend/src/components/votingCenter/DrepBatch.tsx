'use client';

import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { readGovernanceIdentity } from '@/auth/governanceSession';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Modal } from '@/components/ui/Modal';
import { SelectButton } from '@/components/ui/SelectButton';
import { useAdaFormatter } from '@/components/formatting/Values';
import { CONFIGURED_NETWORK_ID } from '@/constants';
import {
  checkVotingFees,
  errorCode,
  MAX_WALLET_UTXOS,
  signVotingFees,
  submitFees,
  type FeeChoice,
  type FeeMode,
} from '@/lib/cardano/votingCenterFees';
import { forgetDraft, lovelaceAsAda, readDraft } from '@/lib/votingCenter';
import { readRationaleDraft } from '@/lib/votingCenterRationale';
import {
  readVoteReceipt,
  writeVoteReceipt,
} from '@/lib/votingCenterVoteReceipt';
import type { CardanoApiWallet } from '@/models/wallet';
import type { QueueAction } from '@/services/requests/votingCenter';
import {
  buildDrepBatch,
  planDrepBatch,
  type BatchGroup,
  type BatchVote,
} from '@/services/requests/votingCenterBatch';
import { votingCenterKey } from './useVotingCenter';

type Outcome =
  | 'ready'
  | 'signing'
  | 'pending'
  | 'confirmed'
  | 'declined'
  | 'rejected'
  | 'failed';
type Group = BatchGroup & { outcome: Outcome; hash?: string };
type Candidate = Omit<BatchVote, 'survey'> & { unpublished: boolean };
const scopeFor = (credential: string, actionRef: string) => ({
  credential,
  actionRef,
  network: CONFIGURED_NETWORK_ID,
});

async function funding(
  wallet: CardanoApiWallet,
  mode: FeeMode,
): Promise<FeeChoice> {
  if (mode === 'sponsored') return { mode };
  const [changeAddress, utxos] = await Promise.all([
    wallet.getChangeAddress(),
    wallet.getUtxos(),
  ]);
  return {
    mode,
    wallet: { changeAddress, utxos: (utxos ?? []).slice(0, MAX_WALLET_UTXOS) },
  };
}

export function DrepBatch({
  credential,
  actions,
}: {
  credential: string;
  actions: QueueAction[];
}) {
  const t = useTranslations('votingCenter');
  const ada = useAdaFormatter();
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [mode, setMode] = useState<FeeMode>('sponsored');
  const [walletId, setWalletId] = useState('');
  const [walletApi, setWalletApi] = useState<CardanoApiWallet>();
  const [problem, setProblem] = useState<
    'failed' | 'selfPay' | 'changed' | 'wallet'
  >();
  const [editing, setEditing] = useState(true);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const wallets = open
    ? Object.entries(window.cardano ?? {}).filter(
        ([, extension]) =>
          typeof extension.enable === 'function' && !!extension.name,
      )
    : [];
  const selectedWallet =
    walletId || (wallets.length === 1 ? wallets[0][0] : '');
  const current = groups.findIndex(({ outcome }) => outcome !== 'confirmed');
  const active = groups[current];
  const pending = active?.outcome === 'pending' ? active : undefined;
  const titles = new Map(
    actions.map(({ action, title }) => [action, title ?? t('review.untitled')]),
  );

  const changeOpen = (next: boolean) => {
    if (lock.current) return;
    if (next && (!groups.length || current === -1)) {
      setGroups([]);
      setEditing(true);
      const available = actions.flatMap(({ action, vote }) => {
        const choice = readDraft(credential, action);
        const scope = scopeFor(credential, action);
        if (!choice || choice === vote?.choice || readVoteReceipt(scope))
          return [];
        const draft = readRationaleDraft(scope);
        return [
          {
            action,
            choice,
            includeSurvey: true,
            rationale: draft?.publication ?? null,
            unpublished: !!draft?.text.trim() && !draft.publication,
          },
        ];
      });
      setCandidates(available);
      setSelected(available.slice(0, 120).map(({ action }) => action));
      setProblem(undefined);
    }
    setOpen(next);
  };

  const setOutcome = (index: number, outcome: Outcome, hash?: string) =>
    setGroups((previous) =>
      previous.map((group, i) =>
        i === index ? { ...group, outcome, hash } : group,
      ),
    );

  useEffect(() => {
    if (!pending?.hash) return;
    const { hash, votes } = pending;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    async function check() {
      try {
        const result = await checkVotingFees(hash);
        if (cancelled) return;
        if (
          result.txHash === hash &&
          (result.state === 'confirmed' || result.state === 'rejected')
        ) {
          for (const vote of votes) {
            const scope = scopeFor(credential, vote.action);
            if (readVoteReceipt(scope)?.hash === hash)
              writeVoteReceipt(scope, null);
            if (
              result.state === 'confirmed' &&
              readDraft(credential, vote.action) === vote.choice
            )
              forgetDraft(credential, vote.action);
          }
          setOutcome(current, result.state, hash);
          if (result.state === 'confirmed')
            void client.invalidateQueries({
              queryKey: votingCenterKey(credential, 'queue'),
            });
          return;
        }
      } catch {
        // A missing response does not imply the transaction was rejected.
      }
      if (!cancelled) timer = setTimeout(() => void check(), 2500);
    }
    if (open) void check();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [client, credential, current, open, pending]);

  const reportFailure = (error: unknown) => {
    const code = errorCode(error);
    setProblem(
      code === 'sponsorship_limit_reached' || code === 'sponsorship_unavailable'
        ? 'selfPay'
        : code === 'vote_survey_changed' ||
            code === 'voting_transaction_too_large'
          ? 'changed'
          : 'failed',
    );
  };

  const run = async (step: 'plan' | 'sign') => {
    if (lock.current || (step === 'sign' && (!active || active === pending)))
      return;
    lock.current = true;
    setBusy(true);
    setProblem(undefined);
    const matching = async (wallet: CardanoApiWallet) => {
      try {
        return (
          (await readGovernanceIdentity(wallet, 'drep')).credential ===
          credential
        );
      } catch {
        return false;
      }
    };
    try {
      const wallet =
        walletApi ??
        (await window.cardano?.[selectedWallet]?.enable({
          extensions: [{ cip: 95 }],
        }));
      if (!wallet || !(await matching(wallet))) {
        setProblem('wallet');
        return;
      }
      setWalletApi(wallet);
      const fee = await funding(wallet, mode);
      if (step === 'plan') {
        const votes = candidates
          .filter(({ action }) => selected.includes(action))
          .map(({ action, choice, rationale, includeSurvey }) => ({
            action,
            choice,
            rationale,
            includeSurvey,
          }));
        const plan = await planDrepBatch(credential, votes, fee);
        setEditing(false);
        setGroups((old) => [
          ...old.filter(({ outcome }) => outcome === 'confirmed'),
          ...plan.map((group): Group => ({ ...group, outcome: 'ready' })),
        ]);
        return;
      }
      if (!active) return;
      if (
        active.votes.some(({ action }) =>
          readVoteReceipt(scopeFor(credential, action)),
        )
      ) {
        setProblem('changed');
        return;
      }
      const draft = await buildDrepBatch(credential, active.votes, fee);
      if (!(await matching(wallet))) {
        setProblem('wallet');
        return;
      }
      setOutcome(current, 'signing');
      const signedAt = Date.now();
      const outcome = await signVotingFees(wallet, draft, (payload) => {
        for (const vote of active.votes)
          writeVoteReceipt(scopeFor(credential, vote.action), {
            hash: draft.txHash,
            choice: vote.choice,
            survey: !!vote.survey,
            accepted: false,
            signedAt,
          });
        return submitFees(payload);
      });
      if (
        outcome.status === 'submitted' ||
        outcome.status === 'pending' ||
        outcome.status === 'confirmed'
      ) {
        setOutcome(current, 'pending', draft.txHash);
      } else {
        for (const { action } of active.votes) {
          const scope = scopeFor(credential, action);
          if (readVoteReceipt(scope)?.hash === draft.txHash)
            writeVoteReceipt(scope, null);
        }
        if (outcome.status === 'offer-self-pay') setProblem('selfPay');
        setOutcome(
          current,
          outcome.status === 'declined' || outcome.status === 'rejected'
            ? outcome.status
            : 'failed',
        );
      }
    } catch (error) {
      reportFailure(error);
    } finally {
      setBusy(false);
      lock.current = false;
    }
  };

  const canEdit = !busy && !pending;
  const replan = () => {
    setGroups((old) => old.filter(({ outcome }) => outcome === 'confirmed'));
    // A vote with a receipt was sent outside this batch; planning it again would block every retry.
    const remaining = groups
      .slice(current)
      .flatMap(({ votes }) => votes)
      .filter(({ action }) => !readVoteReceipt(scopeFor(credential, action)));
    setCandidates((old) =>
      old.filter(({ action }) =>
        remaining.some((vote) => vote.action === action),
      ),
    );
    setSelected(remaining.map(({ action }) => action));
    setEditing(true);
    if (problem === 'selfPay') setMode('self-pay');
    setProblem(undefined);
  };
  const reserveSelection = (action: string, checked: boolean) =>
    setSelected((old) =>
      checked
        ? [...old, action].slice(0, 120)
        : old.filter((ref) => ref !== action),
    );
  const statusText = (outcome: Outcome) => t(`batch.outcome.${outcome}`);
  return (
    <Modal
      open={open}
      onOpenChange={changeOpen}
      dismissible={!busy}
      hideCloseButton={busy}
      size="rationale"
      focusTitle
      title={t('voteOnSeveral')}
      trigger={<Button variant="secondary">{t('voteOnSeveral')}</Button>}
    >
      <div className="flex min-w-0 flex-col gap-4 pb-6 wrap-anywhere">
        {editing && (
          <>
            {candidates.length ? (
              <>
                <p>{t('batch.choose')}</p>
                <p role="status">
                  {t('batch.selected', { count: selected.length })}
                </p>
                <fieldset
                  className="flex min-w-0 flex-col gap-2"
                  disabled={busy}
                >
                  <legend className="sr-only">{t('batch.choose')}</legend>
                  {candidates.map((vote) => (
                    <div
                      key={vote.action}
                      className="border-border-subtle border-b pb-2"
                    >
                      <Checkbox
                        label={t('batch.saved', {
                          title: titles.get(vote.action) ?? vote.action,
                          choice: t(`choice.${vote.choice}`),
                        })}
                        checked={selected.includes(vote.action)}
                        disabled={
                          busy ||
                          (!selected.includes(vote.action) &&
                            selected.length >= 120)
                        }
                        onCheckedChange={(checked) =>
                          reserveSelection(vote.action, checked)
                        }
                      />
                      <p>
                        {t(
                          vote.rationale
                            ? 'batch.anchored'
                            : vote.unpublished
                              ? 'batch.unpublished'
                              : 'batch.noAnchor',
                        )}
                      </p>
                      {selected.includes(vote.action) && (
                        <Checkbox
                          label={t('batch.includeSurvey')}
                          checked={vote.includeSurvey}
                          disabled={busy}
                          onCheckedChange={(includeSurvey) =>
                            setCandidates((old) =>
                              old.map((candidate) =>
                                candidate.action === vote.action
                                  ? { ...candidate, includeSurvey }
                                  : candidate,
                              ),
                            )
                          }
                        />
                      )}
                    </div>
                  ))}
                </fieldset>
                {wallets.length > 0 && (
                  <SelectButton
                    label={t('batch.wallet')}
                    showLabel
                    value={selectedWallet}
                    disabled={busy}
                    options={wallets.map(([value, wallet]) => ({
                      value,
                      label: wallet.name,
                    }))}
                    onValueChange={(id) => {
                      setWalletId(id);
                      setWalletApi(undefined);
                    }}
                  />
                )}
                {!wallets.length && <p>{t('batch.noWallet')}</p>}
                <SelectButton
                  label={t('batch.payment')}
                  showLabel
                  value={mode}
                  disabled={busy}
                  options={(['sponsored', 'self-pay'] as const).map(
                    (value) => ({ value, label: t(`batch.mode.${value}`) }),
                  )}
                  onValueChange={(value) =>
                    setMode(value === 'sponsored' ? value : 'self-pay')
                  }
                />
                <div>
                  <Button
                    onClick={() => void run('plan')}
                    disabled={!selectedWallet || !selected.length || busy}
                  >
                    {t(busy ? 'batch.preparing' : 'batch.review')}
                  </Button>
                </div>
              </>
            ) : (
              <p>{t('batch.empty')}</p>
            )}
          </>
        )}
        {groups.length > 0 && (
          <>
            <p role="status">
              {t('batch.signatures', {
                count: groups.filter(({ outcome }) => outcome !== 'confirmed')
                  .length,
              })}
            </p>
            {!editing && <p>{t('batch.independent')}</p>}
            {groups.map((group, index) => (
              <section
                key={group.votes[0].action}
                data-batch-group={index + 1}
                className="border-border-subtle rounded-medium flex flex-col gap-2 border p-3"
              >
                <h3 className="type-title-sm">
                  {t('batch.transaction', { index: index + 1 })}
                </h3>
                <p role="status">{statusText(group.outcome)}</p>
                <p>
                  {t('batch.size', {
                    size: group.size,
                    limit: group.maxTxSize,
                  })}{' '}
                  ·{' '}
                  {t('batch.fee', {
                    fee: ada(lovelaceAsAda(group.feeLovelace), 'headline'),
                  })}
                </p>
                <ul className="list-disc ps-5">
                  {group.votes.map((vote) => (
                    <li key={vote.action}>
                      {t('batch.saved', {
                        title: titles.get(vote.action) ?? vote.action,
                        choice: t(`choice.${vote.choice}`),
                      })}
                      <div>
                        {vote.survey
                          ? t('batch.surveyAnswer', {
                              choice: t(`choice.${vote.choice}`),
                              source: t(`batch.source.${vote.survey.source}`),
                            })
                          : t('batch.noSurvey')}
                      </div>
                      <div>
                        {vote.rationale
                          ? t('batch.anchor', { url: vote.rationale.url })
                          : t('batch.noAnchor')}
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            {!editing && active && !pending && (
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={
                    busy ||
                    !!(problem && problem !== 'failed' && problem !== 'wallet')
                  }
                  onClick={() => void run('sign')}
                >
                  {t(
                    active.outcome === 'ready' || active.outcome === 'signing'
                      ? 'batch.sign'
                      : 'batch.retry',
                    { index: current + 1 },
                  )}
                </Button>
                <Button
                  variant="secondary"
                  disabled={!canEdit}
                  onClick={replan}
                >
                  {t('batch.reviewUnsent')}
                </Button>
              </div>
            )}
          </>
        )}
        {problem && <p role="alert">{t(`batch.problem.${problem}`)}</p>}
      </div>
    </Modal>
  );
}
