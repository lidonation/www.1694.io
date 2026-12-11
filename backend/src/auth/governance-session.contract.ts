import { z } from 'zod';

export const governanceRoleSchema = z.enum([
  'drep',
  'delegator',
  'spo',
  'committee',
]);
const credential = z.string().min(1).max(128);
/** Roles the wallet challenge signs in today; pool and committee sessions come from the role sign-in of spec 25 §7.3. */
export const governanceIdentitySchema = z.object({
  role: z.enum(['drep', 'delegator']),
  credential,
});
const coseHex = z
  .string()
  .max(32768)
  .regex(/^(?:[0-9a-f]{2})+$/i);
export const governanceLoginSchema = governanceIdentitySchema.extend({
  challengeId: z.uuid(),
  signature: coseHex,
  signatureKey: coseHex,
});
export const governanceClaimsSchema = z.object({
  role: governanceRoleSchema,
  credential,
  exp: z.number().int().positive(),
  networkId: z.union([z.literal(0), z.literal(1)]),
});
export type GovernanceRole = z.infer<typeof governanceRoleSchema>;
export type GovernanceSignIn = z.infer<typeof governanceIdentitySchema>;
export interface GovernanceIdentity {
  role: GovernanceRole;
  credential: string;
}
export type GovernanceLogin = z.infer<typeof governanceLoginSchema>;
/** Roles whose votes are signed away from the browser and kept on 1694.io (spec 25 §7.4). */
export const OFFLINE_VOTER_ROLES = ['spo', 'committee'] as const;
export type OfflineVoterRole = (typeof OFFLINE_VOTER_ROLES)[number];
export const isOfflineVoterRole = (
  role: GovernanceRole,
): role is OfflineVoterRole =>
  (OFFLINE_VOTER_ROLES as readonly string[]).includes(role);
export const GOVERNANCE_COOKIE = '__Host-governance1694';

/** The stake pool a delegator's wallet is staked with; labels are null when its metadata is missing or unreadable. */
export interface SessionPool {
  id: string;
  name: string | null;
  ticker: string | null;
}

/**
 * The session as the browser reads it. A delegator's also names their DRep and
 * pool, so the signal screen can say who sees the answer (spec 25, section 7.5).
 */
export interface GovernanceSessionView extends GovernanceIdentity {
  delegatedTo?: string;
  drepName?: string | null;
  pool?: SessionPool | null;
  expiresAt: string;
}
