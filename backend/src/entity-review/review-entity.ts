import { ENTITY_NAME_SQL } from '../entity-registry/entities.sql';
import { publicEntityLogoSchema } from '../entity-registry/entity-registry.schema';

/** The entity as every reviewer queue shows it beside an item (spec 18 section 5). */
export type ReviewEntity = {
  id: string;
  slug: string;
  name: string;
  kind: string;
  initials: string;
  logo: { light: string; dark: string; icon: string | null } | null;
  /** Accounts with an approved claim on the profile: the counter the entity's status is drawn from. */
  managers: number;
  /** The domain of the website the public record names, if any. */
  domain: string | null;
};

/** One jsonb object per entity; expects the entity aliased as `e`. */
export const REVIEW_ENTITY_SQL = `jsonb_build_object(
  'id',e.id,'slug',e.slug,'name',${ENTITY_NAME_SQL},'kind',e.kind,
  'logo',(SELECT value FROM entity_details WHERE entity_id=e.id AND field='logo'),
  'website',(SELECT value#>>'{}' FROM entity_details WHERE entity_id=e.id AND field='website'),
  'managers',e.approved_claim_count)`;

export type StoredReviewEntity = Omit<
  ReviewEntity,
  'initials' | 'logo' | 'domain'
> & { logo: unknown; website: string | null };

/** A website's host without `www.`, as a claim's email address is checked against it. */
export function websiteDomain(website: string | null | undefined) {
  if (!website) return null;
  try {
    return new URL(website).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
}

/** Two letters for the tile when no logo may be shown, as the public tile draws them. */
export function entityInitials(name: string) {
  const words = name
    .normalize('NFC')
    .split(/[\s\-–—_/·.,&+]+/u)
    .map((word) => word.replace(/[^\p{L}\p{N}]/gu, ''))
    .filter(Boolean);
  const letters =
    words.length > 1
      ? [words[0], words[1]].map((word) => Array.from(word)[0])
      : Array.from(words[0] ?? '').slice(0, 2);
  return letters.join('').toLocaleUpperCase();
}

export function reviewEntity({
  logo,
  website,
  ...entity
}: StoredReviewEntity): ReviewEntity {
  const parsed = logo === null ? null : publicEntityLogoSchema.safeParse(logo);
  return {
    ...entity,
    initials: entityInitials(entity.name),
    logo: parsed?.success
      ? {
          light: parsed.data.light,
          dark: parsed.data.dark,
          icon: parsed.data.icon ?? null,
        }
      : null,
    domain: websiteDomain(website),
  };
}
