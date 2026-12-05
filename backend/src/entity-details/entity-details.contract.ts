import { z } from 'zod';

export const ENTITY_LOGO_BYTES = 1_000_000;
export const ENTITY_LOGO_RIGHTS =
  'I have the right to use this logo, and 1694.io may show it.';
export const detailLabels = {
  name: 'Name changed',
  description: 'Description changed',
  logo: 'Logo changed',
  website: 'Website changed',
  x: 'X changed',
  github: 'GitHub changed',
  cardano_forum: 'Cardano Forum changed',
} as const;
export type DetailField = keyof typeof detailLabels;
export const reviewedFields = new Set<DetailField>(['name', 'logo', 'website']);
const text = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((v) => v.trim().length > 0, 'Must not be blank');
const link = (hosts?: string[]) =>
  z
    .string()
    .max(2048)
    .url()
    .refine((v) => {
      try {
        const u = new URL(v);
        return (
          u.protocol === 'https:' &&
          !u.username &&
          !u.password &&
          (!u.port || u.port === '443') &&
          (!hosts || hosts.includes(u.hostname))
        );
      } catch {
        return false;
      }
    }, 'Use HTTPS and the correct site, without credentials or a nonstandard port');
export const editEntityDetailsSchema = z.object({
  name: text(200).optional(),
  description: text(280).optional(),
  website: link().optional(),
  x: link(['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com']).optional(),
  github: link(['github.com', 'www.github.com']).optional(),
  cardano_forum: link(['forum.cardano.org']).optional(),
  logoRights: z
    .union([z.literal(true), z.literal('true')])
    .transform(() => true as const)
    .optional(),
});
export type EditEntityDetails = z.infer<typeof editEntityDetailsSchema>;
export const detailChangeIdSchema = z.uuid();
export const decideEntityDetailSchema = z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('approve') }),
  z.object({ decision: z.literal('decline'), reason: text(5000) }),
]);
export type DecideEntityDetail = z.infer<typeof decideEntityDetailSchema>;
export type DetailChange = {
  id: string;
  entityId: string;
  field: DetailField;
  oldValue: unknown;
  newValue: unknown;
  submittedAt: Date;
  state: 'pending' | 'superseded' | 'approved' | 'declined';
  decidedAt: Date | null;
  reason: string | null;
};
export type QueuedDetailChange = DetailChange & {
  entitySlug: string;
  entityName: string | null;
};
