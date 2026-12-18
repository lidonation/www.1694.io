'use client';

import { useCallback, useMemo, useState } from 'react';
import { sessionGeneration } from '@/auth/sessionState';
import { parseDisplayHandle } from '@/components/ui/ADAHandleChip';
import { CONFIGURED_NETWORK, urls } from '@/constants/urls';
import { useAuth } from '@/context/authContext';
import { handleDRepId } from '@/lib/handleDRepId';
import { getShowAdaHandles, useShowAdaHandles } from './useShowAdaHandles';
import type {
  CheckedAdaHandle,
  HandleBatch,
  VisibleHandleOptions,
} from './visibleAdaHandle.types';

type Listener = (result: CheckedAdaHandle | null) => void;
type Entry = {
  address: string;
  session: number | null;
  listeners: Set<Listener>;
  result?: CheckedAdaHandle;
};
// Only visible subscribers retain an entry. A replacement gets a fresh set,
// so a late reply cannot reach a recycled row, even with the same address.
const active = new Map<string, Entry>();
const queued = new Set<Entry>();
let timer: ReturnType<typeof setTimeout> | undefined;

// The backend allows 60 lookups per minute per client. Remember checked
// answers (including "none") so scrolling a row back into view or remounting
// a list does not ask again. Keyed by session so logout drops them.
const CHECKED_TTL = 10 * 60 * 1000;
const CHECKED_MAX = 2000;
const checked = new Map<
  string,
  { result: CheckedAdaHandle | null; until: number }
>();
const checkedKey = (address: string, session: number | null) =>
  `${session}|${address}`;

function remembered(address: string, session: number | null) {
  const key = checkedKey(address, session);
  const hit = checked.get(key);
  if (!hit) return undefined;
  if (hit.until > Date.now()) return hit;
  checked.delete(key);
  return undefined;
}

function remember(entry: Entry, result: CheckedAdaHandle | null) {
  if (checked.size >= CHECKED_MAX)
    checked.delete(checked.keys().next().value as string);
  checked.set(checkedKey(entry.address, entry.session), {
    result,
    until: Date.now() + CHECKED_TTL,
  });
}

/** Only the shapes POST /handles/lookup accepts for this network: one foreign
 * or malformed identifier makes the backend reject the whole batch (400). */
export function isLookupIdentifier(
  value: string,
  network: 'preview' | 'mainnet',
) {
  const test = network === 'preview' ? '_test' : '';
  return (
    new RegExp(`^(addr|stake)${test}1[0-9a-z]{1,118}$`).test(value) ||
    // CIP-129 DRep IDs carry a header byte: 29 bytes, 53 data characters.
    /^drep1[0-9a-z]{53}$/.test(value)
  );
}

/** Test seam: forget remembered answers. */
export function resetVisibleAdaHandleCache() {
  checked.clear();
}

function current(entry: Entry) {
  return entry.listeners.size > 0 && entry.session === sessionGeneration();
}

async function lookup(entries: Entry[], retry = false) {
  const live = entries.filter(current);
  if (!live.length || !getShowAdaHandles()) return;
  const addresses = [...new Set(live.map((entry) => entry.address))];
  try {
    const response = await fetch(
      `${urls.baseServerUrl.replace(/\/$/, '')}/handles/lookup`,
      {
        method: 'POST',
        signal: AbortSignal.timeout(15000),
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ addresses }),
      },
    );
    if (!response.ok) return;
    const { results, pending }: HandleBatch = await response.json();
    if (!getShowAdaHandles() || !results || !Array.isArray(pending)) return;
    const waiting: Entry[] = [];
    for (const entry of live) {
      if (!current(entry)) continue;
      const value = results[entry.address];
      if (value === undefined && pending.includes(entry.address))
        waiting.push(entry);
      if (value === null) remember(entry, null);
      if (
        !value ||
        typeof value.handle !== 'string' ||
        !parseDisplayHandle(value.handle) ||
        !['handle', 'nft_subhandle', 'drep'].includes(value.kind) ||
        typeof value.checkedAt !== 'string' ||
        !Number.isFinite(Date.parse(value.checkedAt))
      )
        continue;
      entry.result = value;
      remember(entry, value);
      entry.listeners.forEach((listener) => listener(value));
    }
    if (!retry && waiting.length)
      setTimeout(() => void lookup(waiting, true), 5000);
  } catch {
    // Passive enrichment must never replace a row with an error or loader.
  }
}

function flush() {
  timer = undefined;
  const byAddress = new Map<string, Entry[]>();
  for (const entry of queued) {
    const group = byAddress.get(entry.address) ?? [];
    group.push(entry);
    byAddress.set(entry.address, group);
  }
  queued.clear();
  const groups = [...byAddress.values()];
  for (let i = 0; i < groups.length; i += 100)
    void lookup(groups.slice(i, i + 100).flat());
}

function subscribe(
  key: string,
  address: string,
  session: number | null,
  listener: Listener,
) {
  let entry = active.get(key);
  if (!entry) {
    const hit = remembered(address, session);
    entry = {
      address,
      session,
      listeners: new Set(),
      result: hit?.result ?? undefined,
    };
    active.set(key, entry);
    if (!hit) {
      queued.add(entry);
      timer ??= setTimeout(flush, 20);
    }
  }
  entry.listeners.add(listener);
  if (entry.result) listener(entry.result);
  return () => {
    entry.listeners.delete(listener);
    if (!entry.listeners.size) {
      active.delete(key);
      queued.delete(entry);
    }
  };
}

/** Attach ref to the always-rendered identity, never to the optional chip.
 * Supply a canonical public address or CIP-129 ID, not a display label. */
export function useVisibleAdaHandle(
  address: string | null | undefined,
  { pageKey, network = CONFIGURED_NETWORK }: VisibleHandleOptions = {},
) {
  const show = useShowAdaHandles();
  const { isAuthenticated } = useAuth();
  const session = sessionGeneration();
  const trimmed = address?.trim() ?? '';
  // Callers pass CIP-105 or CIP-129 DRep IDs; the endpoint takes CIP-129
  // only. Anything else still has to pass isLookupIdentifier below.
  const id = trimmed.startsWith('drep')
    ? (handleDRepId(trimmed) ?? trimmed)
    : trimmed;
  // Each deployment has exactly one network. Never send foreign identities
  // to the configured endpoint, even during a network transition.
  const enabled =
    show && network === CONFIGURED_NETWORK && isLookupIdentifier(id, network);
  const scope = useMemo(
    () => ({
      address: id,
      session,
      pageKey,
      network,
      isAuthenticated,
      enabled,
    }),
    [id, session, pageKey, network, isAuthenticated, enabled],
  );
  const [answer, setAnswer] = useState<{
    scope: typeof scope;
    result: CheckedAdaHandle;
  } | null>(null);
  const ref = useCallback(
    (node: Element | null) => {
      if (
        !node ||
        !scope.enabled ||
        typeof IntersectionObserver === 'undefined'
      )
        return;
      let stop: (() => void) | undefined;
      let disposed = false;
      const observer = new IntersectionObserver((entries) => {
        if (disposed) return;
        for (const entry of entries) {
          if (entry.isIntersecting) {
            stop ??= subscribe(
              JSON.stringify(scope),
              scope.address,
              scope.session,
              (result) => setAnswer(result ? { scope, result } : null),
            );
          } else if (stop) {
            stop();
            stop = undefined;
            setAnswer(null);
          }
        }
      });
      observer.observe(node);
      return () => {
        disposed = true;
        observer.disconnect();
        stop?.();
      };
    },
    [scope],
  );
  return { ref, result: answer?.scope === scope ? answer.result : null };
}
