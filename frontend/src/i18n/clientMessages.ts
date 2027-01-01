import type english from '../../messages/en.json';
import type { MessageTree } from './messages';

export type ClientNamespace = keyof typeof english;

// Header, footer, search, shared dialogs (including wallet and governance sign-in),
// and locale-level loading, not-found and error states.
export const shellNamespaces = [
  'appNotices',
  'cardanoSigner',
  'claimEntry',
  'common',
  'delegationResult',
  'delegationReview',
  'drepRegistration',
  'entityWalletSigning',
  'feedback',
  'footer',
  'globalSearch',
  'govToolSteps',
  'governanceActionStates',
  'governanceReference',
  'governanceSignIn',
  'homeOpening',
  'markdownEditor',
  'mboRoutes',
  'myDonations',
  'noteDraft',
  'notificationMenu',
  'ownership',
  'preferences',
  'roleSignIn',
  'savedItems',
  'sessionEnded',
  'shell',
  'signedMessage',
  'system',
  'transactionResult',
  'transactionTracker',
  'ui',
  'unsavedChanges',
  'valueFormatting',
  'votingCenter',
  'walletMenu',
  'walletSession',
  'walletSignIn',
] as const satisfies readonly ClientNamespace[];

// Route groups shared by more than one segment; keep each list alphabetical.
export const pulseNamespaces = [
  'delegators',
  'directory',
  'ekklesiaResults',
  'homePanels',
  'noteRationale',
  'ownerRationale',
  'profileHosting',
  'profileStates',
  'pulse',
  'timeline',
  'votesTab',
] as const satisfies readonly ClientNamespace[];

export const proposalDetailNamespaces = [
  'budgetFigures',
  'delegators',
  'directory',
  'ekklesiaResults',
  'entityParts',
  'governanceActionVoters',
  'grants',
  'agreements',
  'memberRequests',
  'mandateAction',
  'mirWithdrawal',
  'earlyTreasury',
  'proposalCards',
  'proposalDecision',
  'proposalDetail',
  'proposalGroups',
  'fundingFigures',
  'proposalOnchain',
  'treasuryTracking',
  'votesTab',
] as const satisfies readonly ClientNamespace[];

export const noteThreadNamespaces = [
  'delegators',
  'directory',
  'homePanels',
  'noteComposer',
  'noteDelete',
  'noteDetail',
  'noteRationale',
  'noteResponses',
  'ownerRationale',
  'profileHosting',
  'profileNotes',
] as const satisfies readonly ClientNamespace[];

export function pickClientMessages(
  messages: MessageTree,
  namespaces: readonly ClientNamespace[],
): MessageTree {
  return Object.fromEntries(namespaces.map((name) => [name, messages[name]]));
}
