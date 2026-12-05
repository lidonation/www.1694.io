import { z } from 'zod';
import type { MboUrlState } from './mboRoutes';

const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const text = z.string().trim().min(1);
const role = z.object({ status: z.enum(['confirmed', 'none', 'unresolved']) });
export const mboGroupSchema = z.object({
  slug,
  name: text,
  kind: z.enum(['MBO', 'DAO', 'Group']),
  kindLabel: text,
  description: text,
  aliases: z.array(text),
  fundingRoles: z.object({ recipient: role, administrator: role }),
  cycles: z.array(z.object({ slug, label: text })),
  defaultCycle: slug.nullable(),
});
export const mboGroupsSchema = z
  .array(mboGroupSchema)
  .refine(
    (groups) =>
      new Set(groups.map((group) => group.slug)).size === groups.length,
    'Duplicate group slug',
  );
export type MboGroup = z.infer<typeof mboGroupSchema>;

export function filterMboGroups(
  groups: readonly MboGroup[],
  state: MboUrlState,
) {
  const query = state.q.toLowerCase();
  return groups
    .filter((group) => {
      const recipient = group.fundingRoles.recipient.status === 'confirmed';
      const administrator =
        group.fundingRoles.administrator.status === 'confirmed';
      if (state.kind && group.kind.toLowerCase() !== state.kind) return false;
      if (
        query &&
        ![group.name, ...group.aliases].some((name) =>
          name.toLowerCase().includes(query),
        )
      )
        return false;
      switch (state.role) {
        case 'recipient':
          return recipient;
        case 'administrator':
          return administrator;
        case 'both':
          return recipient && administrator;
        default:
          return true;
      }
    })
    .toSorted((a, b) => a.name.localeCompare(b.name, 'en'));
}
