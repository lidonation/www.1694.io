'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/context/authContext';
import { useProfileOwnership } from '@/hooks/useProfileOwnership';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { RationaleChoices } from './RationaleChoices';
import { getDRepGovActionsVotes } from '@/services/requests/getDRepGovActionsVotes';
import {
  rationaleEligibility,
  rationaleVoteKey,
  readRationaleReceipt,
} from '@/lib/voteRationale';
import { profileLookupId } from '@/lib/profileRoute';
import { CONFIGURED_NETWORK_ID } from '@/constants/urls';
import type { DRepGovActionVote } from '../../../types/drep-votes';
import { transactionPath } from '@/lib/transactions/receipts';
import { useRouter } from '@/navigation';
import { RationaleDialog } from './OwnerVoteRationale';

/** The votes endpoint's maximum page size, so most DReps need one request. */
const OPEN_VOTES_PAGE_SIZE = 100;

export function NoteRationaleEntry({
  drepId,
  noteId,
  title,
}: {
  drepId: string;
  noteId: number;
  title: string;
}) {
  const { isOwner } = useProfileOwnership(drepId);
  const auth = useAuth();
  const t = useTranslations('noteRationale');
  const [open, setOpen] = useState(false);
  const origin = useRef<HTMLButtonElement | null>(null);
  if (
    !isOwner ||
    !auth.isAuthenticated ||
    !Number.isSafeInteger(noteId) ||
    noteId <= 0
  )
    return null;
  return (
    <>
      <Button
        ref={origin}
        variant="text"
        data-note-rationale={noteId}
        aria-label={t('entryName', { title })}
        onClick={() => setOpen(true)}
      >
        {t('entry')}
      </Button>
      {open && (
        <NoteVoteChooser
          key={`${auth.accountInfo?.stakeKeyBech32}:${drepId}`}
          drepId={drepId}
          noteId={noteId}
          title={title}
          onClose={() => setOpen(false)}
          finalFocus={() =>
            origin.current?.isConnected
              ? origin.current
              : document.querySelector<HTMLElement>(
                  `[data-note-rationale="${noteId}"]`,
                )
          }
        />
      )}
    </>
  );
}
function NoteVoteChooser({
  drepId,
  noteId,
  title,
  onClose,
  finalFocus,
}: {
  drepId: string;
  noteId: number;
  title: string;
  onClose: () => void;
  finalFocus: () => HTMLElement | null;
}) {
  const auth = useAuth();
  const { push } = useRouter();
  const t = useTranslations('noteRationale');
  const v = useTranslations('governanceReference');
  const hint = useId();
  const [rows, setRows] = useState<DRepGovActionVote[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [selected, setSelected] = useState('');
  const [attempt, setAttempt] = useState<{
    action: DRepGovActionVote;
    key: string;
  } | null>(null);
  const [storageFailed, setStorageFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      setLoading(true);
      setFailed(false);
      setSelected('');
      try {
        const all: DRepGovActionVote[] = [];
        let page = 1;
        let totalPages = 1;
        do {
          const response = await getDRepGovActionsVotes(
            profileLookupId(drepId) ?? drepId,
            page,
            OPEN_VOTES_PAGE_SIZE,
            { status: 'voting_open' },
            controller.signal,
          );
          if (controller.signal.aborted) return;
          all.push(
            ...response.data.filter(
              (row) => rationaleEligibility(row, true) === null,
            ),
          );
          totalPages = response.totalPages;
          page++;
        } while (page <= totalPages);
        setRows(all);
        if (all.length === 1) setSelected(all[0].gov_action_proposal_id);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    void load();
    return () => controller.abort();
  }, [drepId, retry]);
  if (attempt)
    return (
      <RationaleDialog
        drepId={drepId}
        action={attempt.action}
        receiptKey={attempt.key}
        stake={auth.accountInfo?.stakeKeyBech32 ?? ''}
        initialNoteId={noteId}
        initialNoteTitle={title}
        onClose={onClose}
        finalFocus={finalFocus}
      />
    );
  return (
    <Modal
      noteDialog
      open
      size="rationale"
      title={t('chooseVote')}
      focusTitle
      finalFocus={finalFocus}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      actions={
        <div className="gap-space-3 flex w-full flex-col">
          {!selected && rows.length > 0 && (
            <p id={hint}>{t('chooseVoteHint')}</p>
          )}
          <div className="gap-space-3 flex flex-col md:flex-row">
            {(loading || failed || rows.length > 0) && (
              <Button
                disabled={loading || failed || !selected || storageFailed}
                aria-describedby={
                  !selected && rows.length > 0 ? hint : undefined
                }
                onClick={() => {
                  const action = rows.find(
                    (row) => row.gov_action_proposal_id === selected,
                  );
                  if (!action) return;
                  const key = rationaleVoteKey(
                    {
                      drepId: profileLookupId(drepId) ?? drepId,
                      stakeAddress: auth.accountInfo?.stakeKeyBech32 ?? '',
                      network: CONFIGURED_NETWORK_ID,
                    },
                    action,
                  );
                  try {
                    const sent = readRationaleReceipt(key);
                    if (sent) {
                      push(transactionPath(sent.hash));
                      onClose();
                    } else setAttempt({ action, key });
                  } catch {
                    setStorageFailed(true);
                  }
                }}
              >
                {t('continue')}
              </Button>
            )}
            <Button variant="secondary" onClick={onClose}>
              {t(!loading && !failed && !rows.length ? 'close' : 'cancel')}
            </Button>
          </div>
        </div>
      }
    >
      <div className="gap-space-4 flex flex-col">
        <p translate="no" lang="" className="type-body-strong wrap-anywhere">
          {title}
        </p>
        {loading ? (
          <div
            role="status"
            aria-label={t('loadingVotes')}
            className="bg-surface-sunken h-24 animate-pulse"
          />
        ) : failed ? (
          <>
            <p role="alert">{t('votesFailed')}</p>
            <Button onClick={() => setRetry((n) => n + 1)}>{t('retry')}</Button>
          </>
        ) : !rows.length ? (
          <p>{t('noVotes')}</p>
        ) : (
          <RationaleChoices
            label={t('chooseVote')}
            value={selected}
            onValueChange={setSelected}
            options={rows.map((row) => ({
              value: row.gov_action_proposal_id,
              label: (
                <span className="min-w-0 wrap-anywhere">
                  <span translate="no" lang="">
                    {row.proposal?.title ?? row.gov_action_proposal_id}
                  </span>
                  <span className="type-caption block">
                    {v(`vote.${row.vote.toLowerCase()}`)}
                  </span>
                </span>
              ),
            }))}
          />
        )}
        {storageFailed && <p role="alert">{t('storageFailed')}</p>}
      </div>
    </Modal>
  );
}
