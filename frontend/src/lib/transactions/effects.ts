import type { QueryClient } from '@tanstack/react-query';
import { ballotKey } from '@/components/votingCenter/useBallot';
import { votingCenterKey } from '@/components/votingCenter/useVotingCenter';
import { CONFIGURED_NETWORK_ID } from '@/constants';
import { QUERY_KEYS } from '@/constants/queryKeys';
import { publishedProfileSources } from '@/lib/profilePublication';
import {
  readProfileOperation,
  reconcileProfileOperation,
} from '@/lib/profileOperation';
import { retireProfileDraft } from '@/lib/profileDraft';
import { clearSentSurveyDraft } from '@/lib/sentSurveyDraft';
import {
  readRationaleReceipt,
  writeRationaleReceipt,
} from '@/lib/voteRationale';
import {
  readVoteReceipt,
  writeVoteReceipt,
} from '@/lib/votingCenterVoteReceipt';
import { surveyProgressStore } from '@/services/requests/surveyAnswerProgress';
import {
  removeBallotVote,
  type BallotRole,
} from '@/services/requests/votingCenterBallot';
import type {
  SentTransaction,
  TransactionReceipt,
  TransactionSubject,
} from './receipts';

type VoteSubject = Extract<TransactionSubject, { kind: 'vote' | 'batch' }>;

const voteScope = (credential: string, actionRef: string) => ({
  credential,
  actionRef,
  network: CONFIGURED_NETWORK_ID,
});

/** The saved votes of this transaction, unless a newer one replaced them. */
function savedVotes(credential: string, tx: SentTransaction) {
  return (tx.actions ?? []).flatMap((action) => {
    const scope = voteScope(credential, action);
    const saved = readVoteReceipt(scope);
    return saved?.hash === tx.hash ? [{ action, scope, saved }] : [];
  });
}

function refreshVotes(client: QueryClient, subject: VoteSubject) {
  const role: BallotRole =
    subject.kind === 'batch' &&
    (subject.role === 'spo' || subject.role === 'committee')
      ? subject.role
      : 'drep';
  void client.invalidateQueries({
    queryKey: ballotKey(subject.credential, role),
  });
  void client.invalidateQueries({
    queryKey: votingCenterKey(subject.credential),
  });
}

const refresh = (client: QueryClient, ...keys: string[]) => {
  for (const key of keys) void client.invalidateQueries({ queryKey: [key] });
};

/** The DRep index reads a new profile minutes after its block. */
const PROFILE_CHECKS_MS = [0, 15_000, 30_000, 60_000, 120_000, 180_000];

/** What the rest of the site does once a transaction is in a block. */
export async function transactionLanded(
  client: QueryClient,
  { subject }: TransactionReceipt,
  tx: SentTransaction,
) {
  switch (subject.kind) {
    case 'poll': {
      const { survey, role, credential, sealed } = subject;
      const id = [survey.tx, survey.index];
      for (const key of ['survey-response-records', 'survey-tally'])
        void client.invalidateQueries({ queryKey: [key, ...id] });
      // The answer is on chain, so the saved progress has done its job.
      await surveyProgressStore(
        {
          tx_hash: survey.tx,
          survey_index: survey.index,
          submission_mode: sealed ? 1 : 0,
        },
        { role, credential },
      ).clear();
      return;
    }
    case 'vote':
    case 'batch':
      // A vote the ballot still lists keeps its receipt, so it is never sent twice.
      await Promise.allSettled(
        savedVotes(subject.credential, tx).map(
          async ({ action, scope, saved }) => {
            if (saved.ballot)
              await removeBallotVote(subject.credential, action, saved.ballot);
            writeVoteReceipt(scope, null);
          },
        ),
      );
      refreshVotes(client, subject);
      return;
    case 'delegation':
      refresh(client, QUERY_KEYS.getAdaHolderCurrentDelegationKey);
      return;
    case 'registration':
    case 'retirement':
      refresh(
        client,
        QUERY_KEYS.getSingleDRepKey,
        QUERY_KEYS.getDRepRegStatusKey,
      );
      return;
    case 'survey':
      clearSentSurveyDraft(tx.hash);
      return;
    case 'profile': {
      const { drepId, stakeAddress, network } = subject;
      const scope = { drepId, stakeAddress, network };
      if (readProfileOperation(scope)?.txHash !== tx.hash) return;
      for (const wait of PROFILE_CHECKS_MS) {
        if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
        const operation = await reconcileProfileOperation(
          scope,
          publishedProfileSources,
        );
        if (operation?.txHash !== tx.hash) return;
        if (operation.state !== 'published') continue;
        await retireProfileDraft(
          scope,
          operation.draftSavedAt,
          operation.draftRevision,
        );
        return;
      }
      return;
    }
    case 'rationale': {
      const saved = readRationaleReceipt(subject.receiptKey);
      if (saved?.hash === tx.hash)
        writeRationaleReceipt(subject.receiptKey, {
          ...saved,
          state: 'published',
        });
      return;
    }
    case 'cancellation':
  }
}

/** Frees whatever the refused transaction was holding, so it can be signed again. */
export function transactionRefused(
  client: QueryClient,
  { subject }: TransactionReceipt,
  tx: SentTransaction,
) {
  if (subject.kind !== 'vote' && subject.kind !== 'batch') return;
  for (const { scope } of savedVotes(subject.credential, tx))
    writeVoteReceipt(scope, null);
  refreshVotes(client, subject);
}
