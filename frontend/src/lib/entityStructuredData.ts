import { entityLogo, type EntityProfile } from './entityProfile';
import { entityPath } from './entityRoutes';
import { publicOrigin } from './publicMetadata';
import type { GraphNode } from './webpageStructuredData';

/** One `@id` per entity, the same in every language and on every page. */
export const entityNodeId = (slug: string) =>
  `${publicOrigin()}${entityPath(slug)}#entity`;

/** A catalogue logo is a path on this site; an uploaded one has its own host. */
export const logoImage = (address: string) => ({
  '@type': 'ImageObject',
  url: new URL(address, publicOrigin()).href,
});

function entityType(kind: EntityProfile['identity']['kind']['value']) {
  if (kind === 'person') return 'Person';
  if (kind === 'open_source_project') return 'Project';
  return 'Organization';
}

/**
 * The organisation, project or person a profile is about. Wallets, claim status
 * and fund figures are 1694.io's records, not facts about its identity, and are
 * never published here.
 */
export function entitySubject(profile: EntityProfile): GraphNode {
  const { name, kind, description, links } = profile.identity;
  const type = entityType(kind.value);
  const website = links.find((link) => link.kind === 'website');
  const logo = entityLogo(profile);
  const picture = logo && logoImage(logo.light);
  return {
    '@type': type,
    '@id': entityNodeId(profile.slug),
    name: name.value,
    description: description?.value,
    // schema.org gives a person an image, not a logo.
    [type === 'Person' ? 'image' : 'logo']: picture,
    url: website?.value,
    sameAs: links.filter((link) => link !== website).map((link) => link.value),
  };
}
