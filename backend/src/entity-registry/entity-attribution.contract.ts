import { z } from 'zod';

/** A public attribution, not proof of wallet control or authorship. */
export const entityAttributionSchema = z.object({
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  name: z.string().trim().min(1),
  status: z.enum(['unclaimed', 'claimed', 'claimed_wallet_linked']),
  logo: z
    .object({
      light: z
        .string()
        .regex(/^\/images\/funding-groups\/[a-z0-9-]+\.(?:png|svg|webp)$/),
      dark: z
        .string()
        .regex(/^\/images\/funding-groups\/[a-z0-9-]+\.(?:png|svg|webp)$/),
      icon: z
        .string()
        .regex(/^\/images\/funding-groups\/[a-z0-9-]+\.(?:png|svg|webp)$/)
        .nullable(),
      permission: z.string().trim().min(1),
    })
    .nullable(),
  tie: z.object({
    basis: z.enum(['action_metadata', 'public_record', 'lido_nation']),
    recordedOn: z.iso.date(),
  }),
});
export type EntityAttribution = z.infer<typeof entityAttributionSchema>;

/** Source namespace of the curated proposal record, never the linked action. */
export const proposalEntitySource = (group: string, cycle: string) =>
  `group/${group}/cycle/${cycle}`;
