import type { OgTypeDefinition } from '../og-type';
import { budgetProposalType } from './budget-proposal';
import { drepType } from './drep';
import { fundedEntityType } from './funded-entity';
import { governanceActionType } from './governance-action';
import { governanceActionWorkType } from './governance-action-work';
import { surveyType } from './survey';
import { voterType } from './voter';
import { noteType } from './note';
import { sectionType } from './section';

/**
 * Every OG type the worker renders, one file per type in this folder (#803).
 * Each name must also be in `OG_TYPE_NAMES` (packages/og-queue/src/og-types.ts);
 * the module checks both lists at boot.
 */
export const OG_TYPE_DEFINITIONS: readonly OgTypeDefinition<any>[] = [
  governanceActionType(),
  governanceActionWorkType(),
  budgetProposalType(),
  drepType(),
  surveyType(),
  fundedEntityType(),
  voterType(),
  noteType(),
  sectionType(),
];
