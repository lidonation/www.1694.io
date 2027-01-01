import type { AwardSource } from './entityBodyOfWork';
import { entityCurrencies, type EntityDirectoryState } from './entityDirectory';
import type { NetworkNode, NetworkView, NodeOf } from './entityNetwork';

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

/** What the filters leave of the network. The picture and the list both show this. */
export function filterNetwork(
  view: NetworkView,
  { q, kind, profile }: Pick<EntityDirectoryState, 'q' | 'kind' | 'profile'>,
  sourceName: SourceName,
) {
  const term = q.toLocaleLowerCase();
  const named = (name?: string) =>
    Boolean(name?.toLocaleLowerCase().includes(term));
  const matches = (node: NodeOf<'entity'>) =>
    (!kind || node.entityKind === kind) &&
    (!profile || (node.status === 'unclaimed') === (profile === 'unclaimed'));

  const kept = new Set(
    view.nodes
      .filter((node) => node.kind !== 'entity' || matches(node))
      .map(({ id }) => id),
  );
  const keptLinks = view.links.filter(
    ({ from, to }) => kept.has(from) && kept.has(to),
  );
  const connected = ends(keptLinks);
  const found = view.nodes.filter(
    (node) =>
      kept.has(node.id) &&
      (node.kind !== 'person' || connected.has(node.id)) &&
      (named(nodeName(node, sourceName)) ||
        (node.kind === 'funder' && named(node.entity?.name))),
  );
  const foundIds = new Set(found.map(({ id }) => id));
  const links = term
    ? keptLinks.filter(({ from, to }) => foundIds.has(from) || foundIds.has(to))
    : keptLinks;
  const shown = ends(links);

  const linked = ends(view.links);
  const alone = found.filter(
    (node): node is NodeOf<'entity'> =>
      node.kind === 'entity' && !linked.has(node.id),
  );
  const nodes = view.nodes.filter(
    (node) =>
      shown.has(node.id) ||
      (foundIds.has(node.id) &&
        (node.kind === 'funder' || linked.has(node.id))),
  );
  // Four funding sources are entities of the directory. The reply does not give their
  // kind or profile, so a filter on those cannot count them.
  const inDirectory = (node: NetworkNode) =>
    node.kind === 'entity' ||
    (node.kind === 'funder' && node.entity !== null && !kind && !profile);
  const entities = found.filter(inDirectory).length;
  return {
    nodes,
    links,
    /** Entities with no award or link on record. */
    unlinked: alone.filter((node) => !node.unavailable?.length),
    /** Entities without a link here, for which a source could not be read. */
    unread: alone.filter((node) => node.unavailable?.length),
    count: {
      entities,
      of: view.nodes.filter(
        (node) =>
          node.kind === 'entity' ||
          (node.kind === 'funder' && node.entity !== null),
      ).length,
      funders: nodes.filter((node) => node.kind === 'funder').length,
      people: nodes.filter((node) => node.kind === 'person').length,
    },
    empty: term ? found.length === 0 : entities === 0,
  };
}
export type FilteredNetwork = ReturnType<typeof filterNetwork>;
