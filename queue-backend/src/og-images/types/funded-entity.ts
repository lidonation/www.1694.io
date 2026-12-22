import { createHash } from 'node:crypto';
import { z } from 'zod';
import {
  adaValue,
  column,
  countValue,
  epochValue,
  figureSlot,
  logoTile,
  ogFrame,
  row,
  spacer,
  statusChip,
  title,
} from '../kit';
import { inlineImage } from '../inline-image';
import { isOgMessageKey, ogText } from '../og-text';
import { defineOgType } from '../og-type';
import {
  FUNDED_ENTITY_OG_THROTTLE_MS,
  OG_DEFAULT_LOCALE,
  type OgLocale,
} from '../queue';
import { sourceApi } from './governance-action';

/**
 * Treasury-funded entity and MBO group preview images (#798), drawn to the
 * Penpot board "OG — Funded entity" (#790): its logo as on its profile page
 * (initials without one), a chip naming it an MBO
 * group or a treasury-funded entity, the name over its kind, then the total
 * it has received from the treasury (since its first payout epoch) and its
 * latest payout. An MBO group linked to an entity shares that entity's image;
 * the entity's slug is the image id.
 *
 * Payouts are the enacted treasury withdrawals of the actions the entity is
 * tied to as recipient, read from the same public records its profile page
 * lists, so an administered withdrawal never counts as received. A payout
 * another entity also receives cannot be split, so, as on the profile's funds
 * figures (#499), it is left out of both figures and counted beside them.
 */

export const FUNDED_ENTITY_OG = 'funded-entity';

/** The slice of `GET /entities/:slug` the image needs. */
export const fundedEntitySource = z.object({
  slug: z.string(),
  identity: z.object({
    name: z.object({ value: z.string().min(1) }),
    // A kind added later draws no subtitle rather than failing the render.
    kind: z.object({ value: z.string() }),
    logo: z
      .object({
        value: z
          .object({ dark: z.string(), icon: z.string().nullish() })
          .nullish(),
      })
      .nullish(),
  }),
  alsoOn1694: z.object({ groups: z.array(z.object({ slug: z.string() })) }),
});
export type FundedEntitySource = z.infer<typeof fundedEntitySource>;

/** One row of `GET /entities/:slug/governance-actions`. */
export const entityActionTie = z.object({
  id: z.string(),
  type: z.string().nullable(),
  status: z.string().nullable(),
  // Rows from a backend without the role column count as received, as before.
  role: z.enum(['recipient', 'administrator']).default('recipient'),
  // Received by another entity too; rows from an older backend are unshared.
  shared: z.boolean().default(false),
});
export type EntityActionTie = z.infer<typeof entityActionTie>;

const lovelace = z.string().regex(/^\d+$/);
/** The slice of `GET /governance-actions/:id` a payout needs. */
export const payoutActionSource = z.object({
  lifecycle: z.object({
    enactment: z.object({ epoch: z.number().int().nonnegative() }).nullish(),
  }),
  treasury: z
    .object({ withdrawals: z.array(z.object({ amountLovelace: lovelace })) })
    .nullish(),
});
export type PayoutActionSource = z.infer<typeof payoutActionSource>;

/** One enacted withdrawal: the epoch it was paid in and its lovelace. */
export type Payout = { epoch: number; lovelace: bigint };

/** Exactly what the image draws; the content hash covers this and nothing else. */
export type FundedEntityOg = {
  name: string;
  /** The dark-theme logo as an inline image, or null to draw initials. */
  logo: string | null;
  /** `MBO group` when a funding group page links the entity, else `Treasury-funded`. */
  chip: string;
  kind: string | null;
  /** `₳ 2.31M`, or null before any payout. */
  totalReceived: string | null;
  firstEpoch: number | null;
  /** `₳ 180,000`: the whole ADA paid in the latest payout epoch. */
  latestPayout: string | null;
  latestEpoch: number | null;
  /** Enacted payouts shared with another entity, left out of both figures. */
  sharedPayouts: number;
};

/** A tie that paid this entity: it receives the withdrawal and it was enacted. */
export const isReceivedPayout = (tie: EntityActionTie) =>
  tie.role === 'recipient' &&
  tie.type === 'treasury-withdrawal' &&
  tie.status === 'enacted';

/** The payout of one enacted action; null before enactment or with no withdrawals. */
export function payoutOf(action: PayoutActionSource): Payout | null {
  const epoch = action.lifecycle.enactment?.epoch;
  const withdrawals = action.treasury?.withdrawals ?? [];
  if (epoch === undefined || epoch === null || !withdrawals.length) return null;
  return {
    epoch,
    lovelace: withdrawals.reduce(
      (sum, withdrawal) => sum + BigInt(withdrawal.amountLovelace),
      BigInt(0),
    ),
  };
}

// Whole ADA, rounded down: no figure shows lovelace.
const wholeAda = (value: bigint) => Number(value / BigInt(1_000_000));

/** The figure model from the profile and its enacted payouts. */
export function fundedEntityOg(
  entity: FundedEntitySource,
  payouts: readonly Payout[],
  sharedPayouts = 0,
  logo: string | null = null,
  locale: OgLocale = OG_DEFAULT_LOCALE,
): FundedEntityOg {
  const t = ogText(locale);
  const kind = `entity.kind.${entity.identity.kind.value}`;
  const base = {
    name: entity.identity.name.value.trim(),
    logo,
    chip: t(
      entity.alsoOn1694.groups.length
        ? 'entity.chip.mbo'
        : 'entity.chip.funded',
    ),
    kind: isOgMessageKey(kind) ? t(kind) : null,
    sharedPayouts,
  };
  if (!payouts.length)
    return {
      ...base,
      totalReceived: null,
      firstEpoch: null,
      latestPayout: null,
      latestEpoch: null,
    };
  const epochs = payouts.map((payout) => payout.epoch);
  const latestEpoch = Math.max(...epochs);
  const total = payouts.reduce(
    (sum, payout) => sum + payout.lovelace,
    BigInt(0),
  );
  // Two withdrawals enacted in one epoch arrive as one payout.
  const latest = payouts
    .filter((payout) => payout.epoch === latestEpoch)
    .reduce((sum, payout) => sum + payout.lovelace, BigInt(0));
  return {
    ...base,
    totalReceived: adaValue(wholeAda(total), locale, 'short', 'headline'),
    firstEpoch: Math.min(...epochs),
    latestPayout: `₳\u00a0${countValue(wholeAda(latest), locale)}`,
    latestEpoch,
  };
}

/** The note under Total received: since when, and the shared payouts it leaves out (32 characters fit). */
function totalNote(data: FundedEntityOg, locale: OgLocale) {
  const t = ogText(locale);
  const count = countValue(data.sharedPayouts, locale);
  if (data.firstEpoch === null) {
    if (!data.sharedPayouts) return t('entity.noPayout');
    return t(
      data.sharedPayouts === 1 ? 'entity.sharedOne' : 'entity.sharedMany',
      { count },
    );
  }
  const since = t('entity.since', { epoch: epochValue(data.firstEpoch) });
  return data.sharedPayouts
    ? `${since} · ${t('entity.sharedSuffix', { count })}`
    : since;
}

export function renderFundedEntity(
  data: FundedEntityOg,
  locale: OgLocale = OG_DEFAULT_LOCALE,
) {
  const t = ogText(locale);
  return ogFrame({
    section: t('entity'),
    children: [
      row(
        logoTile({ name: data.name, src: data.logo }),
        column(statusChip(data.chip, 'info'), title(data.name, data.kind)),
      ),
      spacer(),
      row(
        figureSlot({
          label: t('entity.totalReceived'),
          value: data.totalReceived ?? '—',
          note: totalNote(data, locale),
        }),
        figureSlot({
          label: t('entity.latestPayout'),
          value: data.latestPayout ?? '—',
          note:
            data.latestEpoch === null
              ? null
              : t('epoch', { epoch: epochValue(data.latestEpoch) }),
        }),
      ),
    ],
  });
}

/** Where the worker reads public entity records: the backend API. */
export type FundedEntityReader = {
  entity(slug: string): Promise<FundedEntitySource | null>;
  ties(slug: string): Promise<EntityActionTie[]>;
  action(id: string): Promise<PayoutActionSource | null>;
  /** Every published entity slug, for the daily sweep. */
  slugs(): Promise<string[]>;
  /** The logo at a site path as an inline image; null when it cannot be drawn. */
  logo(path: string): Promise<string | null>;
};

const TIE_PAGE_SIZE = 100;
/** A runaway pager stops here: 2,000 ties is far beyond any entity. */
const MAX_TIE_PAGES = 20;
/** The directory's fixed page size is 24; this bounds the sweep at 4,800. */
const MAX_DIRECTORY_PAGES = 200;
/** An entity paid by more enacted actions than this keeps its last image. */
export const MAX_PAYOUT_ACTIONS = 100;

const tiePage = z.object({
  data: z.array(entityActionTie),
  totalPages: z.number().int().nonnegative(),
});
const directoryPage = z.object({
  data: z.array(z.object({ slug: z.string() })),
  totalPages: z.number().int().nonnegative(),
});

const LOGO_TIMEOUT_MS = 10_000;
/** The two places the site publishes entity logos (its `entityLogoUrl`). */
const CATALOGUE_LOGO =
  /^\/images\/funding-groups\/[a-z0-9-]+\.(?:png|svg|webp)$/;
const UPLOADED_LOGO =
  /^\/entity-logos\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

export function backendFundedEntityReader(
  base = () => process.env.OG_SOURCE_API_URL,
  fetcher: typeof fetch = fetch,
  site = () => process.env.OG_SITE_URL,
): FundedEntityReader {
  const get = sourceApi(base, fetcher);
  const entityPath = (slug: string) => `/entities/${encodeURIComponent(slug)}`;
  return {
    async logo(path) {
      // Uploaded logos come from the API; catalogue logos ship with the site.
      const catalogue = CATALOGUE_LOGO.test(path);
      if (!catalogue && !UPLOADED_LOGO.test(path)) return null;
      const root = (catalogue ? site() : base())?.replace(/\/$/, '');
      if (!root) return null;
      try {
        const response = await fetcher(`${root}${path}`, {
          redirect: 'error',
          signal: AbortSignal.timeout(LOGO_TIMEOUT_MS),
        });
        return await inlineImage(response, { svg: catalogue });
      } catch {
        // A missing logo draws initials; the figures still render.
        return null;
      }
    },
    async entity(slug) {
      const body = await get(entityPath(slug));
      // A retired alias answers `{ slug, redirected }`: its image is the target's.
      if (body === null || (body as { redirected?: unknown }).redirected)
        return null;
      const entity = fundedEntitySource.parse(body);
      // Another spelling of the slug would store a second image for one entity.
      return entity.slug === slug ? entity : null;
    },
    async ties(slug) {
      const ties: EntityActionTie[] = [];
      for (let page = 1; page <= MAX_TIE_PAGES; page++) {
        const body = await get(
          `${entityPath(slug)}/governance-actions?page=${page}&pageSize=${TIE_PAGE_SIZE}`,
        );
        if (body === null) break;
        const parsed = tiePage.parse(body);
        ties.push(...parsed.data);
        if (page >= parsed.totalPages) break;
      }
      return ties;
    },
    async action(id) {
      const body = await get(`/governance-actions/${encodeURIComponent(id)}`);
      return body === null ? null : payoutActionSource.parse(body);
    },
    async slugs() {
      const slugs = new Set<string>();
      for (let page = 1; page <= MAX_DIRECTORY_PAGES; page++) {
        const body = await get(`/entities?page=${page}`);
        if (body === null) break;
        const parsed = directoryPage.parse(body);
        for (const entity of parsed.data) slugs.add(entity.slug);
        if (page >= parsed.totalPages) break;
      }
      return [...slugs];
    },
  };
}

export function fundedEntityType(
  reader: FundedEntityReader = backendFundedEntityReader(),
) {
  return defineOgType<FundedEntityOg>({
    type: FUNDED_ENTITY_OG,
    async source(slug) {
      const entity = await reader.entity(slug);
      if (!entity) return null;
      const received = (await reader.ties(slug)).filter(isReceivedPayout);
      const paid = received.filter((tie) => !tie.shared);
      // Too many to read in one job: keep the last image rather than undercount.
      if (paid.length > MAX_PAYOUT_ACTIONS) return null;
      const shared = new Set(
        received.filter((tie) => tie.shared).map((tie) => tie.id),
      ).size;
      const payouts: Payout[] = [];
      for (const id of new Set(paid.map((tie) => tie.id))) {
        const action = await reader.action(id);
        const payout = action && payoutOf(action);
        if (payout) payouts.push(payout);
      }
      // The square icon fills the tile better than a wide wordmark.
      // The wide logo stands in when the icon is in a format the card cannot draw.
      const mark = entity.identity.logo?.value;
      let logo: string | null = null;
      for (const path of new Set([mark?.icon, mark?.dark])) {
        if (path) logo = await reader.logo(path);
        if (logo) break;
      }
      return (locale) => fundedEntityOg(entity, payouts, shared, logo, locale);
    },
    // Hashed by content, so a new file at the same path re-renders.
    hashInput: ({ logo, ...figures }) => ({
      ...figures,
      logo: logo ? createHash('sha256').update(logo).digest('hex') : null,
    }),
    cadence: {
      throttleMs: FUNDED_ENTITY_OG_THROTTLE_MS,
      // Entities keep receiving payouts, so none is ever frozen.
      sweep: { pattern: '40 3 * * *', ids: () => reader.slugs() },
    },
    backfillIds: () => reader.slugs(),
    render: renderFundedEntity,
  });
}
