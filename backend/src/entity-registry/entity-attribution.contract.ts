import { z } from 'zod';
import {
  entityLogoSchema,
  entitySlugSchema,
  entityTieBasisSchema,
} from './entity-registry.schema';

const { light, dark, icon, permission } = entityLogoSchema.shape;

/** A public attribution, not proof of wallet control or authorship. */
export const entityAttributionSchema = z.object({
  slug: entitySlugSchema,
  name: z.string().trim().min(1),
  status: z.enum(['unclaimed', 'claimed', 'claimed_wallet_linked']),
  // Only the public display fields; sources and treatment notes stay internal.
  logo: z.object({ light, dark, icon, permission }).nullable(),
  tie: z.object({
    basis: entityTieBasisSchema,
    recordedOn: z.iso.date(),
  }),
});
export type EntityAttribution = z.infer<typeof entityAttributionSchema>;

/** Source namespace of the curated proposal record, never the linked action. */
export const proposalEntitySource = (group: string, cycle: string) =>
  `group/${group}/cycle/${cycle}`;
