import type { Metadata } from 'next';
import type { BreadcrumbItem } from '@/components/ui/navigation.types';

export const mboDirectoryPath = '/cardano-mbos-groups';
export const mboKinds = ['mbo', 'dao', 'group'] as const;
export const mboRoles = ['recipient', 'administrator', 'both'] as const;
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const mboSearchMaxLength = 512;
export type MboUrlState = {
  q: string;
  kind?: (typeof mboKinds)[number];
  role?: (typeof mboRoles)[number];
  cycle?: string;
};

export function isMboSlug(slug: string) {
  return slugPattern.test(slug);
}
export function mboPath(slug: string) {
  if (!isMboSlug(slug)) throw new Error('Invalid group slug');
  return `${mboDirectoryPath}/${slug}` as const;
}
export function mboQuery(state: MboUrlState, detail = false) {
  const params = new URLSearchParams();
  if (detail) {
    if (state.cycle && isMboSlug(state.cycle)) params.set('cycle', state.cycle);
  } else {
    const q = state.q.trim().slice(0, mboSearchMaxLength).trim();
    if (q) params.set('q', q);
    if (state.kind && mboKinds.includes(state.kind))
      params.set('kind', state.kind);
    if (state.role && mboRoles.includes(state.role))
      params.set('role', state.role);
  }
  return params.toString();
}
export function mboLocation(current: string, detail = false) {
  const params = new URLSearchParams(current);
  const state: MboUrlState = { q: '' };
  const dropped = new Set<string>();
  for (const key of new Set(params.keys())) {
    const values = params.getAll(key);
    const value = values[0];
    if (values.length > 1) dropped.add(key);
    if (detail && key === 'cycle' && isMboSlug(value)) state.cycle = value;
    else if (
      !detail &&
      key === 'q' &&
      value.trim().length <= mboSearchMaxLength
    )
      state.q = value.trim();
    else if (
      !detail &&
      key === 'kind' &&
      mboKinds.includes(value as NonNullable<MboUrlState['kind']>)
    )
      state.kind = value as MboUrlState['kind'];
    else if (
      !detail &&
      key === 'role' &&
      mboRoles.includes(value as NonNullable<MboUrlState['role']>)
    )
      state.role = value as MboUrlState['role'];
    else dropped.add(key);
  }
  const query = mboQuery(state, detail);
  return {
    state,
    dropped: [...dropped],
    correction:
      query !== params.toString()
        ? { query, method: 'replace' as const }
        : null,
  };
}
// Search edits replace history and explicit choices push. A choice that also
// commits a pending search edit passes `push` so Back still restores it.
export function mboNavigation(
  current: string,
  changes: Partial<MboUrlState>,
  detail = false,
  method?: 'push' | 'replace',
) {
  return {
    query: mboQuery(
      { ...mboLocation(current, detail).state, ...changes },
      detail,
    ),
    method: method ?? ('q' in changes ? 'replace' : 'push'),
  };
}
export function mboPageFrame(
  group?: { slug: string; name: string },
  labels = { home: 'Home', title: 'MBOs & Groups' },
) {
  const title = `${group ? `${group.name} · ` : ''}${labels.title} · 1694.io`;
  const metadata: Metadata = { title: { absolute: title } };
  const breadcrumbs: BreadcrumbItem[] = [
    { label: labels.home, href: '/' },
    { label: labels.title, ...(group && { href: mboDirectoryPath }) },
  ];
  if (group) breadcrumbs.push({ label: group.name, sourceLanguage: 'en' });
  return { metadata, breadcrumbs };
}
