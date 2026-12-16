import type { CardanoApiWallet } from '@/models/wallet';
import { addressHexToBech32 } from '@/lib/cardano/address';

export type WalletSessionChange = {
  stakeAddress: string;
  /** The `window.cardano` key of the wallet that was signed in. */
  walletId?: string;
} & (
  | { reason: 'account_changed' | 'unavailable' }
  | { reason: 'wrong_network'; walletNetwork: number; expectedNetwork: number }
);

// CIP-30 APIError code AccountChange.
const isAccountChangeError = (error: unknown) =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  error.code === -4;

export function createWalletSession(
  raw: CardanoApiWallet,
  stakeAddress: string,
  expectedNetwork: number,
  onChange: (change: WalletSessionChange) => void,
  matchesIdentity?: () => Promise<boolean>,
) {
  let revoked = false;
  let observing = false;
  const cleanups: (() => void)[] = [];
  const stop = () => {
    revoked = true;
    for (const cleanup of cleanups.splice(0)) {
      try {
        cleanup();
      } catch {
        /* Some extensions remove their own listeners on disconnect. */
      }
    }
  };
  const invalidate = (change: WalletSessionChange) => {
    if (revoked) return;
    stop();
    onChange(change);
  };
  const denied = () =>
    new Error('Wallet session changed. Sign in again before continuing.');
  const check = async () => {
    if (revoked) throw denied();
    try {
      const network = await raw.getNetworkId();
      if (revoked) throw denied();
      if (network !== expectedNetwork) {
        invalidate({
          reason: 'wrong_network',
          stakeAddress,
          walletNetwork: network,
          expectedNetwork,
        });
        throw denied();
      }
      const matches = matchesIdentity
        ? await matchesIdentity()
        : await raw
            .getRewardAddresses()
            .then(([reward]) =>
              Boolean(reward && addressHexToBech32(reward) === stakeAddress),
            );
      if (revoked) throw denied();
      if (!matches) {
        invalidate({ reason: 'account_changed', stakeAddress });
        throw denied();
      }
    } catch (error) {
      if (!revoked)
        invalidate({
          reason: isAccountChangeError(error)
            ? 'account_changed'
            : 'unavailable',
          stakeAddress,
        });
      throw denied();
    }
  };
  const wrap = <T extends object>(target: T): T =>
    new Proxy(target, {
      get(object, property, receiver) {
        const value = Reflect.get(object, property, receiver);
        if (typeof value !== 'function') return value;
        if (
          !['signData', 'signTx', 'signTxs', 'submitTx'].includes(
            String(property),
          )
        )
          return value.bind(object);
        return async (...args: unknown[]) => {
          await check();
          try {
            const result = await value.apply(object, args);
            // A wallet popup can remain open while its selected account changes.
            await check();
            return result;
          } catch (error) {
            if (isAccountChangeError(error))
              invalidate({ reason: 'account_changed', stakeAddress });
            throw error;
          }
        };
      },
    });
  const api = new Proxy(wrap(raw), {
    get(target, property, receiver) {
      if (property === 'experimental' && raw.experimental)
        return wrap(raw.experimental);
      if (property === 'cip95' && raw.cip95) return wrap(raw.cip95);
      return Reflect.get(target, property, receiver);
    },
  });
  let inspecting = false;
  const inspect = () => {
    if (revoked || inspecting) return;
    inspecting = true;
    void check()
      .catch(() => undefined)
      .finally(() => {
        inspecting = false;
      });
  };
  const observe = () => {
    if (observing || revoked) return;
    observing = true;
    window.addEventListener('focus', inspect);
    const visible = () => {
      if (document.visibilityState === 'visible') inspect();
    };
    document.addEventListener('visibilitychange', visible);
    // Some wallets don't report switches, especially while the tab stays focused.
    const timer = window.setInterval(visible, 5_000);
    cleanups.push(
      () => window.removeEventListener('focus', inspect),
      () => document.removeEventListener('visibilitychange', visible),
      () => window.clearInterval(timer),
    );
    const networkChanged = () => {
      void raw
        .getNetworkId()
        .then((walletNetwork) => {
          invalidate({
            reason: 'wrong_network',
            stakeAddress,
            walletNetwork,
            expectedNetwork,
          });
        })
        .catch(() => invalidate({ reason: 'unavailable', stakeAddress }));
    };
    const events = raw.experimental;
    for (const event of ['accountChange', 'networkChange'] as const) {
      try {
        if (!events?.on) continue;
        const listener = event === 'networkChange' ? networkChanged : inspect;
        const dispose = events.on(event, listener);
        cleanups.push(() => {
          if (typeof dispose === 'function') dispose();
          else if (events.off) events.off(event, listener);
          else events.removeListener?.(event, listener);
        });
      } catch {
        /* Focus and pre-operation checks remain available without events. */
      }
    }
  };
  return { api, check, observe, stop };
}
