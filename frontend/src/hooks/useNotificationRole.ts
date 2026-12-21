'use client';

import { useSyncExternalStore } from 'react';
import type { GovernanceSession } from '@/auth/governanceSession';
import { useVerifiedRoles } from '@/components/votingCenter/useVotingCenter';
import { notificationSession } from '@/hooks/notificationSession';

const roleOrder = ['drep', 'committee', 'spo', 'delegator'] as const;
const storageKey = 'notification-role';
const listeners = new Set<() => void>();
let picked: string | null = null;

function readPick() {
  if (picked) return picked;
  try {
    return localStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

/** A pick made in another tab replaces this tab's, so every tab acts for the same role. */
function onStorage(event: StorageEvent) {
  if (event.key !== storageKey && event.key !== null) return;
  picked = null;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  if (!listeners.size) window.addEventListener('storage', onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) window.removeEventListener('storage', onStorage);
  };
}

/** Kept per browser, so the drawer and the settings page act for the same role. */
export function pickNotificationRole(role: string) {
  picked = role;
  try {
    localStorage.setItem(storageKey, role);
  } catch {
    // Storage may be blocked; the choice still holds for this page load.
  }
  listeners.forEach((listener) => listener());
}

export function resetNotificationRoleForTests() {
  picked = null;
  try {
    localStorage.removeItem(storageKey);
  } catch {
    // Storage may be blocked; nothing was kept there.
  }
}

/** Every Voting Center role this browser holds a proof for, once each, DRep first. */
export function notificationRoles(
  active: GovernanceSession | null | undefined,
  verified: GovernanceSession[],
) {
  const roles: GovernanceSession[] = [];
  for (const candidate of [active, ...verified]) {
    const role = notificationSession(candidate);
    if (
      role &&
      !roles.some(
        (seen) =>
          seen.role === role.role && seen.credential === role.credential,
      )
    )
      roles.push(role);
  }
  const rank = (role: GovernanceSession) =>
    roleOrder.indexOf(role.role as (typeof roleOrder)[number]);
  return roles.sort((a, b) => rank(a) - rank(b));
}

/**
 * The role notifications act for: the one picked on this browser, else the
 * first held. Waits for the verified role list; when it cannot be read, the
 * active role alone is used. `ready` holds the list read back while the
 * session itself is being rechecked.
 */
export function useNotificationRole(
  active: GovernanceSession | null | undefined,
  ready = true,
) {
  const verified = useVerifiedRoles(ready && Boolean(active));
  const pick = useSyncExternalStore(subscribe, readPick, () => null);
  const roles = notificationRoles(active, verified.data ?? []);
  return {
    session: roles.find((role) => role.role === pick) ?? roles[0] ?? null,
    roles,
    pending: ready && Boolean(active) && verified.isPending,
  };
}
