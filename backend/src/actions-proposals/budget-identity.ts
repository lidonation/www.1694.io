import { drepIdAliasKey } from '../governance/drep-stake.util';

/** Shared registry key for GovTool hex and legacy/CIP-129 DRep aliases. */
export const budgetDrepKey = (id: string) =>
  /^[a-f0-9]{56,58}$/i.test(id)
    ? `hex:${id.slice(-56).toLowerCase()}`
    : drepIdAliasKey(id);
