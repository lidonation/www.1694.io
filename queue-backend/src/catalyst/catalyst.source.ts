import { outboundFetch } from '../common/http/shared/http-client';
import {
  catalystGroupsFor,
  catalystProposalIdsFor,
} from './shared/catalyst-groups';
import {
  CATALYST_EXPLORER_WEB,
  upstreamPageSchema,
  type UpstreamProposal,
} from './shared/upstream';

const PER_PAGE = 60;
const MAX_PAGES = 5;
const TIMEOUT_MS = 10_000;

/** A proposal and the group it was found in; null when the entity is linked to it by its ID. */
export type LinkedProposal = UpstreamProposal & { groupId: string | null };
export type EntityReading = {
  slug: string;
  proposals: LinkedProposal[];
  /** Linked by ID, but no longer on Catalyst Explorer. */
  missing: string[];
};

/** Every proposal linked to an entity. One part that cannot be read fails the whole reading. */
export async function readEntity(slug: string): Promise<EntityReading> {
  const ids = catalystProposalIdsFor(slug);
  const proposals = new Map<string, LinkedProposal>();
  for (const { id: groupId } of catalystGroupsFor(slug))
    // A Catalyst Explorer without the groups filter answers with every proposal.
    for (const row of await readAll('groups', groupId, PER_PAGE * MAX_PAGES))
      if (!proposals.has(row.id)) proposals.set(row.id, { ...row, groupId });
  const found = new Set<string>();
  for (let i = 0; i < ids.length; i += PER_PAGE) {
    const part = ids.slice(i, i + PER_PAGE);
    for (const row of await readAll('ids', part.join(','), part.length)) {
      found.add(row.id);
      proposals.set(row.id, { ...row, groupId: null });
    }
  }
  if (ids.length && !found.size)
    throw new Error('none of the linked proposals was in the reply');
  // An entity is linked because it has proposals, so an empty reply is a fault, not a 0.
  if (!proposals.size) throw new Error('no linked proposals were in the reply');
  return {
    slug,
    proposals: [...proposals.values()],
    missing: ids.filter((id) => !found.has(id)),
  };
}

/** Reads every page of one filter. More than `most` rows means that the filter was ignored. */
async function readAll(
  filter: 'groups' | 'ids',
  value: string,
  most: number,
): Promise<UpstreamProposal[]> {
  const rows = new Map<string, UpstreamProposal>();
  let total = 0;
  for (let page = 1; page <= MAX_PAGES; page++) {
    const url = new URL(`${CATALYST_EXPLORER_WEB}/api/proposals`);
    url.searchParams.set(filter, value);
    url.searchParams.set('per_page', String(PER_PAGE));
    url.searchParams.set('page', String(page));
    const response = await outboundFetch(url, {
      upstream: 'catalyst',
      cache: { bypass: true },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok)
      throw new Error(`Catalyst Explorer answered ${response.status}`);
    const parsed = upstreamPageSchema.safeParse(await response.json());
    if (!parsed.success) throw new Error('the reply has an unexpected shape');
    ({ total } = parsed.data);
    if (total > most) throw new Error(`the ${filter} filter was not applied`);
    for (const row of parsed.data.data) rows.set(row.id, row);
    if (!parsed.data.next_page_url || !parsed.data.data.length) break;
  }
  if (rows.size < total)
    throw new Error(`the reply has ${rows.size} of ${total} proposals`);
  return [...rows.values()];
}
