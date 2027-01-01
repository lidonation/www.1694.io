import { z } from 'zod';
import { awardSources } from './entityBodyOfWork';
import { entityKinds, networkNodeId } from './entityDirectory';
import { awardedTotals } from './entityProfile';

const nodeId = z.string().regex(networkNodeId);
const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const source = z.enum(awardSources);
const count = z.number().int().nonnegative();
const day = z.iso.date().nullable();
const web = z.string().regex(/^https?:\/\/[^\s]+$/);
const evidence = z.object({
  basis: z.string(),
  recordedOn: z.string(),
  urls: z.array(web),
});
const publicLinks = z.array(z.object({ url: web, source: evidence }));
const unavailable = z.array(source).optional();

const awardTotals = z.array(
  z.object({
    meaning: z.enum(['withdrawn', 'awarded', 'paid', 'received']),
    currency: z.string().min(1),
    value: z.string().regex(/^\d+(?:\.\d+)?$/),
  }),
);

const funderNode = z.object({
  id: nodeId,
  kind: z.literal('funder'),
  source,
  entity: z.object({ slug, name: z.string().min(1) }).nullable(),
  /** Null when the source could not be read, and then the next three are absent. */
  awards: count.nullable(),
  totals: awardTotals.optional(),
  notPublished: count.optional(),
  undated: count.optional(),
  unavailable,
});
const entityNode = z.object({
  id: nodeId,
  kind: z.literal('entity'),
  slug,
  name: z.string().min(1),
  entityKind: z.enum(entityKinds),
  status: z.enum(['unclaimed', 'claimed', 'claimed_wallet_linked']),
  awardedTotals: awardedTotals.nullable(),
  unavailable,
  person: z.object({ slug, links: publicLinks }).optional(),
});
const personNode = z.object({
  id: nodeId,
  kind: z.literal('person'),
  slug,
  name: z.string().min(1),
  links: publicLinks,
});

const ends = { from: nodeId, to: nodeId };
const awardLine = {
  ...ends,
  source,
  awards: count,
  firstDate: day,
  lastDate: day,
  undated: count,
};
const connection = {
  ...ends,
  startedOn: z.string().nullable(),
  endedOn: z.string().nullable(),
  source: evidence,
};
const receivedLink = z.object({
  kind: z.literal('received'),
  ...awardLine,
  totals: awardTotals,
  notPublished: count,
  shared: z.object({ awards: count, inTotals: z.boolean() }).optional(),
});
const administeredLink = z.object({
  kind: z.literal('administered'),
  ...awardLine,
});
/** Read as a sentence: `from` is the `relation` of `to`. */
const relatedLink = z.object({
  kind: z.literal('related'),
  ...connection,
  relation: z.enum(['investor', 'subcontractor', 'parent', 'member']),
});
const roleLink = z.object({
  kind: z.literal('role'),
  ...connection,
  role: z.enum(['founder', 'executive_lead', 'board_member', 'proposal_lead']),
});

/** The reply of `GET /entities/network`. */
export const entityNetworkResponse = z
  .object({
    nodes: z.array(
      z.discriminatedUnion('kind', [funderNode, entityNode, personNode]),
    ),
    links: z.array(
      z.discriminatedUnion('kind', [
        receivedLink,
        administeredLink,
        relatedLink,
        roleLink,
      ]),
    ),
    sources: z.array(
      z.object({
        source,
        availability: z.enum(['read', 'incomplete', 'unavailable']),
        readAt: z.string().nullable(),
      }),
    ),
  })
  .superRefine(({ nodes, links }, context) => {
    const known = new Set(nodes.map(({ id }) => id));
    for (const end of links.flatMap(({ from, to }) => [from, to]))
      if (!known.has(end))
        context.addIssue({ code: 'custom', message: `No node for ${end}` });
  });

export type NetworkView = z.infer<typeof entityNetworkResponse>;
export type NetworkNode = NetworkView['nodes'][number];
export type NetworkLink = NetworkView['links'][number];
export type NetworkLinkKind = NetworkLink['kind'];
export type NodeOf<Kind extends NetworkNode['kind']> = Extract<
  NetworkNode,
  { kind: Kind }
>;
export type LinkOf<Kind extends NetworkLinkKind> = Extract<
  NetworkLink,
  { kind: Kind }
>;
