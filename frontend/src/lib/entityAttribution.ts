import { z } from 'zod';
import { catalystGroupSlug, hasCatalystProposals } from './catalystProposals';

const logoPath = z
  .string()
  .regex(/^\/images\/funding-groups\/[a-z0-9-]+\.(?:png|svg|webp)$/);

/** A public attribution, not proof of wallet control or authorship. */
export const entityAttributionSchema = z.object({
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  name: z.string().trim().min(1),
  status: z.enum(['unclaimed', 'claimed', 'claimed_wallet_linked']),
  logo: z
    .object({
      light: logoPath,
      dark: logoPath,
      icon: logoPath.nullable(),
      permission: z.string().trim().min(1),
    })
    .nullable(),
  tie: z.object({
    basis: z.enum(['action_metadata', 'public_record', 'lido_nation']),
    recordedOn: z.iso.date(),
  }),
  /** Set on a governance action's entity, so only linked groups are read. */
  catalystGroup: catalystGroupSlug,
  hasCatalystProposals,
});
export type EntityAttribution = z.infer<typeof entityAttributionSchema>;
