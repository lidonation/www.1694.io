import type { TransactionOutcome } from '../../types/transactionOutcome';

export function trackTransaction(
  hash: string,
  poll: (hash: string) => Promise<boolean>,
  events: {
    show: (outcome: TransactionOutcome) => void;
    notice: (outcome: TransactionOutcome) => void;
    confirmed: () => void;
  },
) {
  let visible = true;
  let polling = false;
  let outcome: TransactionOutcome = { status: 'submitted', hash };
  const check = async () => {
    if (polling || outcome.status === 'confirmed') return;
    polling = true;
    outcome = { status: 'submitted', hash };
    if (visible) events.show(outcome);
    let confirmed = false;
    try {
      confirmed = await poll(hash);
    } catch {
      // A polling outage says nothing about whether the network accepted it.
    }
    outcome = { status: confirmed ? 'confirmed' : 'timedOut', hash };
    polling = false;
    if (confirmed) events.confirmed();
    if (visible) events.show(outcome);
    else events.notice(outcome);
  };
  return {
    check,
    dismiss: () => {
      visible = false;
    },
    reopen: () => {
      visible = true;
      events.show(outcome);
    },
  };
}
