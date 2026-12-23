import { pendingReceipt, receiptId, type TransactionReceipt } from './receipts';

type Ref = { tx_hash: string; survey_index: number };

/** The survey index lists an answer or a cancellation within minutes of its block. */
const INDEXING_MS = 10 * 60_000;
/** After this the page's own list tells the story. */
const RECENT_MS = 60 * 60_000;

const about = (
  { subject }: TransactionReceipt,
  kind: 'poll' | 'cancellation',
  { tx_hash, survey_index }: Ref,
) =>
  subject.kind === kind &&
  subject.survey.tx === tx_hash &&
  subject.survey.index === survey_index;

/** The newest answer to this survey sent from this browser and now on chain. */
export function surveyAnswerReceipt(
  receipts: readonly TransactionReceipt[],
  survey: Ref,
  now: number,
) {
  const found = receipts.find(
    (item) =>
      about(item, 'poll', survey) &&
      item.transactions[0].handled === 'landed' &&
      now - item.sentAt < RECENT_MS,
  );
  return (
    found && {
      hash: found.transactions[0].hash,
      pollUntil: found.sentAt + INDEXING_MS,
    }
  );
}

/** This browser's cancellation of the survey, while it is on its way or landed. */
export function surveyCancellationReceipt(
  receipts: readonly TransactionReceipt[],
  survey: Ref,
) {
  const sent = receipts.filter((item) => about(item, 'cancellation', survey));
  const landed = sent.find(
    ({ transactions }) => transactions[0].handled === 'landed',
  );
  const found = landed ?? pendingReceipt(sent, () => true);
  return found && { hash: receiptId(found), landed: found === landed };
}
