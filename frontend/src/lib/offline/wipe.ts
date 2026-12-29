import {
  deleteSavedPages,
  savedAccount,
  setSavedAccount,
  wipeNumber,
  setKeepsItems,
  wipeStored,
} from './store';

const CHANNEL = '1694.saved-data';

/** `elsewhere`: another tab signed out or changed account, so this one ends too. */
type Listener = (elsewhere: boolean) => void;
const listeners = new Set<Listener>();
let known: number | undefined;

const notify = (elsewhere: boolean) => {
  for (const listener of listeners) listener(elsewhere);
};

/**
 * Deletes every saved page and answer, here and in the other tabs (#897). Run
 * when someone signs out or the account changes, never when a session expires.
 */
export async function wipeSavedData(): Promise<void> {
  notify(false);
  setKeepsItems(false);
  try {
    known = await wipeStored();
    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel(CHANNEL);
      channel.postMessage(known);
      channel.close();
    }
  } catch {
    // Storage is blocked, so nothing was ever saved and nothing can be opened.
  }
  // Copies of an earlier number can no longer be opened. If this fails or the
  // tab closes, the worker deletes them at the next start.
  await deleteSavedPages().catch(() => {});
}

/** Wipes when someone else signs in after a session that only expired. */
export async function rememberAccount(stakeAddress: string, network: number) {
  const account = `${network}:${stakeAddress}`;
  try {
    const last = await savedAccount();
    if (last === account) return;
    if (last) await wipeSavedData();
    await setSavedAccount(account);
  } catch {
    // Storage is blocked: nothing is saved either.
  }
}

/** Calls `listener` for every wipe, including one a suspended tab missed. */
export function onWipe(listener: Listener): () => void {
  listeners.add(listener);
  if (listeners.size === 1) watch();
  return () => {
    listeners.delete(listener);
    if (!listeners.size) stop?.();
  };
}

let stop: (() => void) | undefined;
function watch() {
  // This tab hears its own message too, and already knows that number.
  const heard = (number: number) => {
    if (known !== undefined && number <= known) return;
    known = number;
    notify(true);
  };
  const check = async (first = false) => {
    // The first number is read in a background tab too. Without it, a wipe that
    // the tab sleeps through would go unnoticed.
    if (document.hidden && !first) return;
    const number = await wipeNumber().catch(() => undefined);
    if (number === undefined) return;
    if (first || known === undefined) known = Math.max(known ?? 0, number);
    else heard(number);
  };
  const visible = () => void check();
  void check(true);
  document.addEventListener('visibilitychange', visible);
  const channel =
    typeof BroadcastChannel === 'undefined'
      ? undefined
      : new BroadcastChannel(CHANNEL);
  if (channel) channel.onmessage = ({ data }) => heard(data);
  stop = () => {
    document.removeEventListener('visibilitychange', visible);
    channel?.close();
  };
}
