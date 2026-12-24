import { entityNodeId, logoImage } from './entityStructuredData';
import type { MboGroupDetail } from './mboGroupDetail';
import { mboPath } from './mboRoutes';
import { publicOrigin } from './publicMetadata';
import type { GraphNode } from './webpageStructuredData';

/**
 * The organisation a group page is about. A group linked to an entity is that
 * entity: it reuses its `@id` and adds only the name, the one identity fact its
 * page shows.
 */
export function mboGroupSubject(
  identity: MboGroupDetail['identity'],
): GraphNode {
  const organisation = { '@type': 'Organization', name: identity.name };
  if (identity.variant === 'entity-linked')
    return { ...organisation, '@id': entityNodeId(identity.entity.slug) };
  return {
    ...organisation,
    '@id': `${publicOrigin()}${mboPath(identity.slug)}#group`,
    description: identity.description,
    logo: identity.logo && logoImage(identity.logo.light),
    url: identity.officialSite.url,
  };
}
