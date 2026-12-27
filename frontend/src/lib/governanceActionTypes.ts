import type { actionTypes } from './governanceActionParams';

type ActionType = (typeof actionTypes)[number];

export const actionTypesPath = '/learn/cardano-governance-action-types';

/**
 * Who votes on each type and whether it takes effect on chain, as keys of
 * actionTypesPage.votes and actionTypesPage.effect. From the requirements table
 * of CIP-1694 and Articles II.5 and III.1 of the constitution. DReps vote on
 * every type.
 */
export const actionTypeRules = {
  'treasury-withdrawal': { votes: 'committee', effect: 'enacted' },
  'parameter-change': { votes: 'committeeAndSecurity', effect: 'enacted' },
  'hard-fork': { votes: 'all', effect: 'enacted' },
  'committee-update': { votes: 'pools', effect: 'enacted' },
  'new-constitution': { votes: 'committee', effect: 'enacted' },
  'no-confidence': { votes: 'pools', effect: 'enacted' },
  info: { votes: 'all', effect: 'none' },
} as const satisfies Record<
  ActionType,
  {
    votes: 'committee' | 'committeeAndSecurity' | 'pools' | 'all';
    effect: 'enacted' | 'none';
  }
>;

/** One definition, in the words the page shows. */
export type ActionTypeDefinition = {
  type: ActionType;
  name: string;
  what: string;
  votes: string;
  effect: string;
};

/** The definition of a type. Published in markup, so an anchor never changes. */
export const actionTypeHref = (type: ActionType) =>
  `${actionTypesPath}#${type}` as const;
