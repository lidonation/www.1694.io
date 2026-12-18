'use client';

import { useSyncExternalStore } from 'react';
import type { CardanoApiWallet } from '@/models/wallet';
import type { GovernanceRole } from '@/auth/governanceSession';

export const PICKER_ROLES = [
  'stakeholder',
  'drep',
  'spo',
  'committee',
  'keyholder',
] as const;
export const isSurveyRole = (role: GovernanceRole) => role === 'keyholder';
export const menuRole = (role: GovernanceRole) =>
  role === 'delegator' ? 'stakeholder' : role;
/** Roles proved with the signed-in wallet's own keys; they need a site sign-in first. */
export const isWalletRole = (role: GovernanceRole) =>
  role === 'delegator' ||
  role === 'stakeholder' ||
  role === 'drep' ||
  isSurveyRole(role);

export type BrowserRoleProof = {
  api: CardanoApiWallet;
  credential: string;
  stakeAddress?: string;
  rememberMe: boolean;
};

export type WalletMenuView = 'main' | 'roles';
type RoleMenuState = {
  /** The header wallet menu, opened by its trigger or from any page. */
  menuOpen: boolean;
  view: WalletMenuView;
  /** The role the global role sign-in popup is proving, if open. */
  signingIn: GovernanceRole | null;
  browserProof?: BrowserRoleProof;
  claimOptions?: { claimEntry: true; rememberMe: boolean };
  /** What follows a site sign-in started from the wallet menu. */
  afterSignIn: WalletMenuView | GovernanceRole | null;
};

let state: RoleMenuState = {
  menuOpen: false,
  view: 'main',
  signingIn: null,
  afterSignIn: null,
};
const listeners = new Set<() => void>();
function set(next: Partial<RoleMenuState>) {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
const serverState = state;

export function useRoleMenu() {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => serverState,
  );
}

/** Open the header wallet menu, on its role picker when `view` is `roles`. */
export function openWalletMenu(view: WalletMenuView = 'main') {
  set({ menuOpen: true, view });
}
export function setWalletMenuOpen(open: boolean) {
  set(open ? { menuOpen: true } : { menuOpen: false, view: 'main' });
}
export function setWalletMenuView(view: WalletMenuView) {
  set({ view });
}
export function startRoleSignIn(
  role: GovernanceRole,
  browserProof?: BrowserRoleProof,
  claimOptions?: RoleMenuState['claimOptions'],
) {
  set({
    menuOpen: false,
    view: 'main',
    signingIn: menuRole(role),
    browserProof,
    claimOptions,
  });
}
export function endRoleSignIn() {
  set({ signingIn: null, browserProof: undefined, claimOptions: undefined });
}
export function continueAfterSignIn(next: RoleMenuState['afterSignIn']) {
  set({ afterSignIn: next });
}
/** The step queued for after a site sign-in, cleared as it is read. */
export function takeAfterSignIn() {
  const next = state.afterSignIn;
  if (next !== null) set({ afterSignIn: null });
  return next;
}
export const getRoleMenuState = () => state;
export function resetRoleMenuForTests() {
  state = { ...serverState };
}
