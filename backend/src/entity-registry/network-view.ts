import type { AwardReads } from './entity-awards.service';
import { GROUP_SOURCES, sourceSummary, type SourceRead } from './entity-awards';
import {
  AWARD_SOURCES,
  type AwardSource,
  type EntityAward,
} from './entity-awards.contract';
import type { AwardedTotals } from './entity-funds.contract';
import type {
  AdministeredLink,
  EntityNode,
  FunderNode,
  NetworkEvidence,
  NetworkSource,
  NetworkView,
  NodeId,
  PersonNode,
  PublicLink,
  ReceivedLink,
  RelatedLink,
  RoleLink,
} from './network-view.contract';

type StoredSource = { basis: string; recordedOn: string; evidence: string };
type Connection = {
  entityId: string;
  kind: string;
  startedOn: string | null;
  endedOn: string | null;
  source: StoredSource;
};
/** What `NETWORK_RECORDS_SQL` gives. */
export type NetworkRecords = {
  entities: Array<{
    id: string;
    slug: string;
    name: string;
    kind: string;
    status: string;
    groups: string[];
  }>;
  relationships: Array<Connection & { ofEntityId: string }>;
  people: Array<{
    slug: string;
    name: string;
    /** The listed entity that is this person. */
    entityId: string | null;
    links: Array<{ url: string; source: StoredSource }>;
    roles: Connection[];
  }>;
};
type StoredEntity = NetworkRecords['entities'][number];
type Awards = ReadonlyMap<string, AwardReads>;
/** By entity ID, as the directory gives them. Null when they could not be read. */
export type NetworkTotals = ReadonlyMap<string, AwardedTotals> | null;

const funderId = (source: AwardSource): NodeId => `funder:${source}`;

/** The funding source that an entity is, if it is one. */
const sourceOf = ({ groups }: StoredEntity) =>
  groups
    .filter((group) => Object.hasOwn(GROUP_SOURCES, group))
    .map((group) => GROUP_SOURCES[group])[0];

const nodeId = (entity: StoredEntity): NodeId => {
  const source = sourceOf(entity);
  return source ? funderId(source) : `entity:${entity.slug}`;
};

/** Without the end of a sentence, or of a bracket that opened before the address. */
function withoutEnd(url: string): string {
  const address = url.replace(/[.,;:!?]+$/, '');
  const opened = address.split('(').length;
  const closed = address.split(')').length;
  return address.endsWith(')') && closed > opened
    ? withoutEnd(address.slice(0, -1))
    : address;
}

/** Only the addresses in the evidence. Nobody checks its words for personal details. */
const published = ({ evidence, ...source }: StoredSource): NetworkEvidence => ({
  ...source,
  urls: [
    ...new Set((evidence.match(/https?:\/\/[^\s<>"]+/g) ?? []).map(withoutEnd)),
  ],
});
const publicLinks = (
  links: NetworkRecords['people'][number]['links'],
): PublicLink[] =>
  links.map(({ url, source }) => ({ url, source: published(source) }));

function period(days: readonly (string | null)[]) {
  const dated = days.filter((day) => day !== null).sort();
  return {
    firstDate: dated[0] ?? null,
    lastDate: dated.at(-1) ?? null,
    undated: days.length - dated.length,
  };
}

/** Project Catalyst proposals that are linked to more than one entity. */
function teamProposals(awards: Awards): Set<string> {
  const seen = new Set<string>();
  const teams = new Set<string>();
  for (const { reads } of awards.values())
    for (const { id } of reads.find((r) => r.source === 'project-catalyst')
      ?.awards ?? []) {
      if (seen.has(id)) teams.add(id);
      seen.add(id);
    }
  return teams;
}

function receivedLink(
  read: SourceRead,
  to: NodeId,
  teams: ReadonlySet<string>,
): ReceivedLink {
  const { source, awards } = read;
  const summary = sourceSummary(read);
  const inTotals = source === 'project-catalyst';
  const shared = inTotals
    ? awards.filter(({ id }) => teams.has(id)).length
    : summary.shared;
  return {
    kind: 'received',
    source,
    from: funderId(source),
    to,
    awards: awards.length,
    totals: summary.totals,
    notPublished: summary.notPublished,
    ...(shared ? { shared: { awards: shared, inTotals } } : {}),
    ...period(awards.map(({ date }) => date)),
  };
}

/** Every award once and in full, whoever shared it. */
function funderFigures(source: AwardSource, awards: EntityAward[]) {
  const { totals, notPublished } = sourceSummary({
    source,
    readAt: '',
    awards: awards.map((award) => ({ ...award, shared: null })),
  });
  return {
    awards: awards.length,
    totals,
    notPublished,
    undated: period(awards.map(({ date }) => date)).undated,
  };
}

const administeredLink = (days: string[], to: NodeId): AdministeredLink => ({
  kind: 'administered',
  source: 'cardano-treasury',
  from: funderId('cardano-treasury'),
  to,
  awards: days.length,
  ...period(days),
});

function sourceState(source: AwardSource, awards: Awards): NetworkSource {
  const all = [...awards.values()];
  const dates = all.flatMap(({ reads }) =>
    reads.flatMap((read) => (read.source === source ? [read.readAt] : [])),
  );
  const missing = all.some(({ unavailable }) => unavailable.includes(source));
  const partly = dates.length ? 'incomplete' : 'unavailable';
  return {
    source,
    availability: missing ? partly : 'read',
    readAt: dates.sort()[0] ?? null,
  };
}

/** Every node and line of the network view. */
export function networkView(
  { entities, relationships, people }: NetworkRecords,
  awards: Awards,
  totals: NetworkTotals,
): NetworkView {
  const idOf = new Map(entities.map((entity) => [entity.id, nodeId(entity)]));
  const teams = teamProposals(awards);
  const awardLinks = entities.flatMap((entity) => {
    const to = idOf.get(entity.id);
    const { reads, administered } = awards.get(entity.id);
    return [
      ...reads
        .map((read) => receivedLink(read, to, teams))
        // What a funding source awarded itself is no line.
        .filter(({ from }) => from !== to),
      ...(administered.length ? [administeredLink(administered, to)] : []),
    ];
  });

  const sources = AWARD_SOURCES.map((source) => sourceState(source, awards));
  const given = new Map(
    AWARD_SOURCES.map((source) => [source, new Map<string, EntityAward>()]),
  );
  for (const { id } of entities)
    for (const { source, awards: list } of awards.get(id).reads)
      if (idOf.get(id) !== funderId(source))
        for (const award of list) given.get(source).set(award.id, award);
  const missing = (id: string) => {
    const { unavailable } = awards.get(id);
    return unavailable.length ? { unavailable } : {};
  };
  const funders = sources.map(({ source, availability }): FunderNode => {
    const entity = entities.find((e) => sourceOf(e) === source);
    return {
      id: funderId(source),
      kind: 'funder',
      source,
      entity: entity ? { slug: entity.slug, name: entity.name } : null,
      ...(availability === 'unavailable'
        ? { awards: null }
        : funderFigures(source, [...given.get(source).values()])),
      ...(entity ? missing(entity.id) : {}),
    };
  });

  const personOf = new Map(
    people.flatMap((p) => (p.entityId ? [[p.entityId, p] as const] : [])),
  );
  const entityNodes = entities
    .filter((entity) => !sourceOf(entity))
    .map((entity): EntityNode => {
      const person = personOf.get(entity.id);
      return {
        id: idOf.get(entity.id),
        kind: 'entity',
        slug: entity.slug,
        name: entity.name,
        entityKind: entity.kind,
        status: entity.status,
        awardedTotals: totals?.get(entity.id) ?? null,
        ...missing(entity.id),
        ...(person
          ? { person: { slug: person.slug, links: publicLinks(person.links) } }
          : {}),
      };
    });
  const personId = ({ slug, entityId }: NetworkRecords['people'][number]) =>
    (entityId && idOf.get(entityId)) || (`person:${slug}` as const);
  const personNodes = people
    .filter(({ entityId }) => !entityId)
    .map((person): PersonNode => ({
      id: personId(person),
      kind: 'person',
      slug: person.slug,
      name: person.name,
      links: publicLinks(person.links),
    }));

  const related = relationships.map(
    ({ entityId, ofEntityId, kind, source, ...rest }): RelatedLink => ({
      kind: 'related',
      from: idOf.get(entityId),
      to: idOf.get(ofEntityId),
      relation: kind,
      ...rest,
      source: published(source),
    }),
  );
  const roles = people.flatMap((person) =>
    person.roles.map(({ entityId, kind, source, ...rest }): RoleLink => ({
      kind: 'role',
      from: personId(person),
      to: idOf.get(entityId),
      role: kind,
      ...rest,
      source: published(source),
    })),
  );
  return {
    nodes: [...funders, ...entityNodes, ...personNodes],
    links: [...awardLinks, ...related, ...roles],
    sources,
  };
}
