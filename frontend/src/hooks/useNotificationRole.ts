'use client';

import type { GovernanceSession } from '@/auth/governanceSession';
import { useVerifiedRoles } from '@/components/votingCenter/useVotingCenter';
import { notificationSession } from '@/hooks/notificationSession';
import { useSetting } from '@/hooks/useSettings';
import { notificationRoleSetting } from '@/lib/settings/definitions';
import { settings } from '@/lib/settings/service';

const roleOrder = ['drep', 'committee', 'spo', 'delegator'] as const;

/** Kept per browser, so the drawer, the settings page and every tab act for the same role. */
export function pickNotificationRole(role: string) {
  settings.set(notificationRoleSetting, role);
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
  const [pick] = useSetting(notificationRoleSetting);
  const roles = notificationRoles(active, verified.data ?? []);
  return {
    session: roles.find((role) => role.role === pick) ?? roles[0] ?? null,
    roles,
    pending: ready && Boolean(active) && verified.isPending,
  };
}
