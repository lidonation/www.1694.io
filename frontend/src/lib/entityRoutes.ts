import type { Metadata } from 'next';

export const entityDirectoryPath = '/cardano-treasury-funded-entities';
export const legacyEntityPath = '/cardano-funded-entities';
export const entityRoutePages = [
  'profile',
  'record',
  'edit',
  'wallets',
  'claim',
  'dispute',
] as const;
export type EntityRoutePage = (typeof entityRoutePages)[number];
/** Pages rendered by the profile client: the public tabs and the owner tabs. */
export const entityProfileTabs = [
  'profile',
  'record',
  'edit',
  'wallets',
] as const satisfies readonly EntityRoutePage[];
export type EntityProfileTab = (typeof entityProfileTabs)[number];

export function isEntityProfileTab(page?: string): page is EntityProfileTab {
  return (entityProfileTabs as readonly string[]).includes(page ?? '');
}

const pageLabels: Record<EntityRoutePage, string> = {
  profile: 'Profile',
  record: 'Record',
  edit: 'Edit details',
  wallets: 'Linked wallets',
  claim: 'Claim',
  dispute: 'Raise a dispute',
};

const entitySlug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// Owner tabs and the claim/dispute forms are never indexed.
const privateEntityPages: ReadonlySet<EntityRoutePage> = new Set([
  'edit',
  'wallets',
  'claim',
  'dispute',
]);
// Claim and dispute are forms about a profile: their trail links back to it.
const entityFormPages: ReadonlySet<EntityRoutePage> = new Set([
  'claim',
  'dispute',
]);

export function isIndexableEntityPage(page: EntityRoutePage) {
  return !privateEntityPages.has(page);
}

export function isEntitySlug(slug: string) {
  return entitySlug.test(slug);
}

export function entityPath(slug: string, page: EntityRoutePage = 'profile') {
  if (!isEntitySlug(slug)) throw new Error('Invalid entity slug');
  return `${entityDirectoryPath}/${slug}${page === 'profile' ? '' : `/${page}`}`;
}

type Breadcrumb = { label: string; href?: string };

export function entityPageFrame(
  entity?: { slug: string; name: string },
  page: EntityRoutePage = 'profile',
) {
  const prefix = page === 'profile' ? '' : `${pageLabels[page]} · `;
  const title = entity
    ? `${prefix}${entity.name} · Cardano Entities · 1694.io`
    : 'Cardano Entities · 1694.io';
  const metadata: Metadata = {
    title: { absolute: title },
    robots: { index: isIndexableEntityPage(page), follow: true },
  };
  const breadcrumbs: Breadcrumb[] = [{ label: 'Home', href: '/' }];
  if (!entity) {
    breadcrumbs.push({ label: 'Cardano Entities' });
    return { metadata, breadcrumbs };
  }
  breadcrumbs.push({ label: 'Cardano Entities', href: entityDirectoryPath });
  if (entityFormPages.has(page)) {
    breadcrumbs.push(
      { label: entity.name, href: entityPath(entity.slug) },
      { label: pageLabels[page] },
    );
  } else {
    breadcrumbs.push({ label: entity.name });
  }
  return { metadata, breadcrumbs };
}
