import type { EntityManager } from 'typeorm';

export const BUDGET_POLL_REGISTRY = Symbol('BUDGET_POLL_REGISTRY');
export const BUDGET_REGISTRY_AUTHORITY = Symbol('BUDGET_REGISTRY_AUTHORITY');

export interface RegistryResponse {
  id: string;
  drepKey: string;
  vote: boolean;
}
export interface RegistryPoll {
  proposalId: string;
  pollId: string;
  open: boolean;
  responses: RegistryResponse[];
}
/** Local-only fence: no network acquisition, held through the complete callback.
 * The producer must synchronize external writes/closure and invalidate uncertainty
 * before allowing another callback. A fetched-at timestamp or TTL is insufficient.
 */
export interface BudgetRegistryAuthority {
  withCurrent<T>(
    proposalId: string,
    operation: (revision: string) => Promise<T>,
  ): Promise<T>;
}
export interface BudgetPollRegistry {
  withCurrent<T>(
    proposalId: string,
    operation: (
      poll: RegistryPoll,
      manager: EntityManager,
      beginMutation: () => Promise<void>,
    ) => Promise<T>,
  ): Promise<T>;
}
