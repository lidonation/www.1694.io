import { entityNodeId, logoImage } from './entityStructuredData';
import type { MboGroupDetail } from './mboGroupDetail';
import { mboPath } from './mboRoutes';
import { publicOrigin } from './publicMetadata';
import type { GraphNode } from './webpageStructuredData';

/**
 * A group linked to an entity has that entity's `@id`, so a page that refers to
 * a group needs the group's own record to know which one it is.
 */
export const mboGroupNodeId = (identity: MboGroupDetail['identity']) =>
  identity.variant === 'entity-linked'
    ? entityNodeId(identity.entity.slug)
    : `${publicOrigin()}${mboPath(identity.slug)}#group`;

/**
 * The organisation a group page is about. A group linked to an entity is that
 * entity: it reuses its `@id` and adds only the name, the one identity fact its
 * page shows.
 */
export function mboGroupSubject(
  identity: MboGroupDetail['identity'],
): GraphNode {
  const organisation = {
    '@type': 'Organization',
    '@id': mboGroupNodeId(identity),
    name: identity.name,
  };
  if (identity.variant === 'entity-linked') return organisation;
  return {
    ...organisation,
    description: identity.description,
    logo: identity.logo && logoImage(identity.logo.light),
    url: identity.officialSite?.url,
  };
}
