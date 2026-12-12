import { z } from 'zod';

export interface GovtoolSession {
  stakeKey: string;
  expiresAt: string;
  govtoolSessionId?: string;
}
export interface GovtoolStatus {
  authenticated: boolean;
  staySignedIn: boolean;
  user: { govtool_username: string | null };
}
const hex = z
  .string()
  .min(2)
  .max(32768)
  .regex(/^(?:[a-fA-F0-9]{2})+$/);
export const govtoolChallengeSchema = z.object({
  identifier: z.string().min(1).max(128),
});
export const govtoolLoginSchema = govtoolChallengeSchema.extend({
  signedMessage: z.object({
    key: hex,
    signature: hex,
    expectedSignedMessage: z.string().min(1).max(8192),
  }),
});
export type GovtoolLogin = z.infer<typeof govtoolLoginSchema>;
export const govtoolConsentSchema = z.object({ staySignedIn: z.boolean() });
export const govtoolUsernameSchema = z.object({
  govtoolUsername: z.string().regex(/^(?![._])(?=.*[a-z])[a-z0-9._]{1,30}$/),
});
