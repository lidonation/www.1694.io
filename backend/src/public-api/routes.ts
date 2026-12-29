import { describeApi, readSpec } from './api.routes';
import type { RouteDefinition } from './contract';
import {
  getGovernanceAction,
  listGovernanceActions,
} from './governance-actions.routes';

/** Every route of `/v1`, in the order the reference shows them. */
export const PUBLIC_ROUTES: readonly RouteDefinition[] = [
  listGovernanceActions,
  getGovernanceAction,
  describeApi,
  readSpec,
];
