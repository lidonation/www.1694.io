import { z } from 'zod';

export const governanceIdentitySchema = z.object({
  role: z.enum(['drep', 'delegator']),
  credential: z.string().min(1).max(128),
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
export const governanceClaimsSchema = governanceIdentitySchema.extend({
  exp: z.number().int().positive(),
  networkId: z.union([z.literal(0), z.literal(1)]),
});
export type GovernanceIdentity = z.infer<typeof governanceIdentitySchema>;
export type GovernanceLogin = z.infer<typeof governanceLoginSchema>;
export type GovernanceRole = GovernanceIdentity['role'];
export const GOVERNANCE_COOKIE = '__Host-governance1694';
