import type { AwardSource } from './entityBodyOfWork';
import { entityCurrencies, type EntityDirectoryState } from './entityDirectory';
import type {
  LinkOf,
  NetworkLink,
  NetworkNode,
  NetworkView,
  NodeOf,
} from './entityNetwork';

export type SourceName = (source: AwardSource) => string;

/** A funding source goes by its programme's name, also where an entity runs it. */
export const nodeName = (node: NetworkNode, sourceName: SourceName) =>
  node.kind === 'funder' ? sourceName(node.source) : node.name;

/** Ada first, then the others that an entity was awarded. */
export function networkCurrencies({ nodes }: Pick<NetworkView, 'nodes'>) {
  const awarded = new Set<string>(
    nodes.flatMap((node) =>
      node.kind === 'entity'
        ? (node.awardedTotals?.totals.map(({ ticker }) => ticker) ?? [])
        : [],
    ),
  );
  return [
    'ADA',
    ...entityCurrencies.filter((currency) => awarded.has(currency)),
  ] as const;
}

const ends = (links: NetworkView['links']) =>
  new Set(links.flatMap(({ from, to }) => [from, to]));

/** Everything the picture can show, before any filter. Its places come from this. */
export function drawnNetwork({ nodes, links }: NetworkView) {
  const linked = ends(links);
  return {
    nodes: nodes.filter(({ id, kind }) => kind === 'funder' || linked.has(id)),
    links,
  };
}

export const isLink =
  <Kind extends NetworkLink['kind']>(kind: Kind) =>
  (link: NetworkLink): link is LinkOf<Kind> =>
    link.kind === kind;

export const linkKey = (link: NetworkLink) =>
  [
    link.kind,
    link.from,
    link.to,
    'relation' in link && link.relation,
    'role' in link && link.role,
    'startedOn' in link && link.startedOn,
  ].join(' ');

/** A node's links by what they say about it. */
export function linksOf({ links }: Pick<NetworkView, 'links'>, id: string) {
  const to = links.filter((link) => link.to === id);
  const from = links.filter((link) => link.from === id);
  return {
    received: to.filter(isLink('received')),
    administered: to.filter(isLink('administered')),
    given: from.filter(isLink('received')),
    givenToRun: from.filter(isLink('administered')),
    related: links
      .filter(isLink('related'))
      .filter((link) => link.from === id || link.to === id),
    held: from.filter(isLink('role')),
    people: to.filter(isLink('role')),
  };
}

/** What the year control offers, newest first. Undated awards add no year. */
export function networkYears({ links }: Pick<NetworkView, 'links'>) {
  const years = links
    .flatMap((link) =>
      'awards' in link ? [link.firstDate, link.lastDate] : [link.startedOn],
    )
    .flatMap((day) => (day ? Number(day.slice(0, 4)) : []));
  if (!years.length) return [];
  const last = Math.max(...years);
  return Array.from({ length: last - Math.min(...years) + 1 }, (_, i) =>
    String(last - i),
  );
}

/** Each award once, which the lines cannot give: a team's award is on several. */
export const undatedAwards = (
  { nodes }: Pick<NetworkView, 'nodes'>,
  source?: AwardSource,
) =>
  nodes.reduce(
    (sum, node) =>
      node.kind === 'funder' && (!source || node.source === source)
        ? sum + (node.undated ?? 0)
        : sum,
    0,
  );

export type NetworkFilters = Pick<
  EntityDirectoryState,
  'q' | 'kind' | 'profile' | 'source' | 'link' | 'people' | 'until' | 'undated'
>;

/** Whether a link started by the end of the year. One without a date is never given one. */
function startedBy(
  link: NetworkLink,
  { until, undated }: Pick<NetworkFilters, 'until' | 'undated'>,
) {
  const inTime = (day: string) => !until || day.slice(0, 4) <= until;
  if (!('awards' in link)) return !link.startedOn || inTime(link.startedOn);
  if (!until && !undated) return true;
  return (
    (link.firstDate !== null && inTime(link.firstDate)) ||
    (link.undated > 0 && !undated)
  );
}

/** How well a name answers a search: 0 is the name itself. */
function distance(name: string, term: string) {
  const text = name.toLocaleLowerCase();
  if (text === term) return 0;
  if (text.startsWith(term)) return 1;
  if (text.includes(` ${term}`)) return 2;
  return text.includes(term) ? 3 : Infinity;
}

/**
 * What the filters leave of the network. A search names its `matches` and hides nothing, unless
 * `narrow`: then only the matches and what they are linked to stay, as in the list.
 */
export function filterNetwork(
  view: NetworkView,
  filters: NetworkFilters,
  sourceName: SourceName,
  narrow = false,
) {
  const { kind, profile, source, link: linkKind, people } = filters;
  const fits = (node: NetworkNode) => {
    if (node.kind === 'person') return people !== 'off';
    if (node.kind === 'funder') return true;
    return (
      (!kind || node.entityKind === kind) &&
      (!profile || (node.status === 'unclaimed') === (profile === 'unclaimed'))
    );
  };
  const kept = new Set(view.nodes.filter(fits).map(({ id }) => id));
  let links = view.links.filter(
    (link) =>
      kept.has(link.from) &&
      kept.has(link.to) &&
      !(people === 'off' && link.kind === 'role') &&
      startedBy(link, filters),
  );
  if (source) {
    const funded = ends(
      links.filter((link) => 'awards' in link && link.source === source),
    );
    links = links.filter((link) =>
      'awards' in link
        ? link.source === source
        : funded.has(link.to) &&
          (link.kind === 'role' || funded.has(link.from)),
    );
  }
  if (linkKind) links = links.filter((link) => link.kind === linkKind);

  // With one of these, an entity shows only for a link that is left.
  const byLink = source || linkKind || filters.until || filters.undated;
  const linked = ends(view.links);
  const joined = ends(links);
  let nodes = view.nodes.filter(
    (node) =>
      joined.has(node.id) ||
      (node.kind === 'funder' && (!source || node.source === source)) ||
      (node.kind === 'entity' &&
        !byLink &&
        kept.has(node.id) &&
        linked.has(node.id)),
  );
  let alone = view.nodes.filter(
    (node): node is NodeOf<'entity'> =>
      node.kind === 'entity' &&
      !byLink &&
      kept.has(node.id) &&
      !linked.has(node.id),
  );

  const term = filters.q.trim().toLocaleLowerCase();
  const nearest = (node: NetworkNode) =>
    Math.min(
      distance(nodeName(node, sourceName), term),
      node.kind === 'funder' && node.entity
        ? distance(node.entity.name, term)
        : Infinity,
    );
  const matches = term
    ? [...nodes, ...alone]
        .map((node) => ({ node, rank: nearest(node) }))
        .filter(({ rank }) => rank < Infinity)
        .sort(
          (a, b) =>
            a.rank - b.rank ||
            nodeName(a.node, sourceName).localeCompare(
              nodeName(b.node, sourceName),
            ),
        )
        .map(({ node }) => node)
    : [];
  if (term && narrow) {
    const found = new Set(matches.map(({ id }) => id));
    links = links.filter(({ from, to }) => found.has(from) || found.has(to));
    const near = ends(links);
    nodes = nodes.filter(({ id }) => near.has(id) || found.has(id));
    alone = alone.filter(({ id }) => found.has(id));
  }

  // Four funding sources are entities of the directory. The reply does not give their
  // kind or profile, so a filter on those cannot count them.
  const counted = term && narrow ? matches : [...nodes, ...alone];
  const entities = counted.filter(({ kind: k }) => k === 'entity').length;
  const both =
    kind || profile
      ? 0
      : counted.filter((node) => node.kind === 'funder' && node.entity).length;
  const drawnPeople = nodes.filter((node) => node.kind === 'person').length;
  return {
    nodes,
    links,
    matches,
    /** Entities with no award or link on record. */
    unlinked: alone.filter((node) => !node.unavailable?.length),
    /** Entities without a link here, for which a source could not be read. */
    unread: alone.filter((node) => node.unavailable?.length),
    count: {
      nodes: nodes.length + alone.length,
      of: view.nodes.length,
      /** With those that are a funding source too. */
      entities: entities + both,
      both,
      funders: nodes.filter((node) => node.kind === 'funder').length,
      people: drawnPeople,
    },
    empty: term
      ? matches.length === 0
      : entities + drawnPeople === 0 &&
        (Boolean(kind || profile) || links.length === 0),
  };
}
export type FilteredNetwork = ReturnType<typeof filterNetwork>;
