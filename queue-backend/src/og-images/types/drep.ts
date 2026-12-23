import { createHash } from 'node:crypto';
import { bech32 } from 'bech32';
import { z } from 'zod';
import {
  adaValue,
  avatar,
  column,
  epochValue,
  figureSlot,
  ogFrame,
  row,
  spacer,
  statusChip,
  title,
  type OgTone,
} from '../kit';
import { inlineImage } from '../inline-image';
import { ogText } from '../og-text';
import { defineOgType } from '../og-type';
import {
  DREP_OG_THROTTLE_MS,
  OG_DEFAULT_LOCALE,
  type OgLocale,
} from '../queue';
import { latestEpoch } from './governance-action';

/**
 * DRep profile preview images (#795), drawn to the Penpot boards "OG — DRep
 * profile" and "OG — DRep profile — long name" (#790): avatar, status chip,
 * name over the short DRep ID, then voting power, delegators who joined and
 * left this epoch, and participation. Figures come from the same public
 * records the profile page reads.
 */

export const DREP_OG = 'drep';

type DRepStatus = 'active' | 'inactive' | 'retired';
/** Chip colour by status; the words are in `../messages`. */
const TONE: Record<DRepStatus, OgTone> = {
  active: 'ok',
  inactive: 'warn',
  retired: 'bad',
};

const nameText = (value: unknown): string => {
  if (typeof value === 'string') return value.trim();
  if (value && typeof value === 'object' && '@value' in value)
    return nameText(value['@value']);
  return '';
};

/** The slice of `GET /dreps/:id/voter` the image shows. */
export const drepRecord = z.object({
  view: z.string().nullish(),
  type: z.string().nullish(),
  active: z.boolean().nullish(),
  retired: z.boolean(),
  voting_power: z.union([z.string(), z.number()]).nullish(),
  drep_name: z.unknown().optional(),
  image_url: z.unknown().optional(),
  metadata: z
    .object({
      json_metadata: z
        .object({
          body: z
            .object({ givenName: z.unknown(), dRepName: z.unknown() })
            .partial()
            .nullish(),
        })
        .partial()
        .nullish(),
    })
    .partial()
    .nullish(),
});
export type DRepRecord = z.infer<typeof drepRecord>;

/** `GET /dreps/:id/activity/figures`: the epoch and this epoch's movements. */
export const drepFigures = z.object({
  epoch: z.number().int().nonnegative(),
  summary: z.object({
    epochChanges: z
      .object({
        epoch: z.number().int(),
        joined: z.number().int().nonnegative(),
        left: z.number().int().nonnegative(),
      })
      .nullish(),
  }),
});
export type DRepFigures = z.infer<typeof drepFigures>;

/** `GET /dreps/:id/governance-participation`; rate on the 0–100 scale. */
export const drepParticipation = z.object({
  rate: z.number().min(0).max(100).nullable(),
  /** Why there is no rate, e.g. `history_unverified`. */
  reason: z.string().nullish(),
});
export type DRepParticipation = z.infer<typeof drepParticipation>;

/** Exactly what the image draws; the hash covers this, with the photo digested. */
export type DRepOg = {
  name: string;
  /** CIP-105 ID cut to `drep1x9d4a8vq…2k0lp`. */
  shortId: string;
  status: DRepStatus;
  /** Formatted as printed, so stake noise below the shown digits never re-renders. */
  votingPower: string;
  epoch: number;
  /** Null when the delegation history is not proven through this epoch. */
  changes: { joined: number; left: number } | null;
  /** As the profile page prints it, e.g. `94.12%`, or why there is no rate. */
  participation: { value: string; note: string };
  /** Inline PNG or JPEG data URI, or null for initials. */
  photo: string | null;
};

/** The CIP-105 spelling of a DRep credential, or null for anything else. */
export function canonicalDRepId(id: string): string | null {
  try {
    const decoded = bech32.decode(id, 200);
    const bytes = bech32.fromWords(decoded.words);
    let script: boolean;
    let hash: number[];
    if (
      decoded.prefix === 'drep' &&
      bytes.length === 29 &&
      (bytes[0] === 0x22 || bytes[0] === 0x23)
    ) {
      script = bytes[0] === 0x23;
      hash = bytes.slice(1);
    } else if (
      (decoded.prefix === 'drep' || decoded.prefix === 'drep_script') &&
      bytes.length === 28
    ) {
      script = decoded.prefix === 'drep_script';
      hash = bytes;
    } else return null;
    return bech32.encode(
      script ? 'drep_script' : 'drep',
      bech32.toWords(hash),
      200,
    );
  } catch {
    return null;
  }
}

export const shortDRepId = (id: string) =>
  id.length <= 20 ? id : `${id.slice(0, 13)}…${id.slice(-5)}`;

const participationPercent = (rate: number, locale: OgLocale) =>
  new Intl.NumberFormat(locale, {
    style: 'percent',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(rate / 100);

/**
 * The participation tile. Without a rate it says why, as `ProfileParticipation`
 * does on the profile page: a bare dash beside a large voting power reads as
 * "never votes".
 */
function participationTile(
  participation: DRepParticipation | null,
  locale: OgLocale,
): DRepOg['participation'] {
  const t = ogText(locale);
  if (typeof participation?.rate === 'number' && !participation.reason)
    return {
      value: participationPercent(participation.rate, locale),
      note: t('drep.sinceRegistration'),
    };
  switch (participation?.reason) {
    case 'history_unverified':
      return { value: t('drep.checkingHistory'), note: t('drep.noRateYet') };
    case 'no_closed_actions':
      return { value: t('drep.noneYet'), note: t('drep.noClosedActions') };
    default:
      return {
        value: t('drep.notAvailable'),
        note: t('drep.sinceRegistration'),
      };
  }
}

/** The name the profile page shows: metadata given name, then the gateway name. */
export function drepDisplayName(
  record: DRepRecord,
  locale: OgLocale = OG_DEFAULT_LOCALE,
) {
  const body = record.metadata?.json_metadata?.body;
  return (
    [body?.givenName, body?.dRepName, record.drep_name]
      .map(nameText)
      .find(Boolean) ?? ogText(locale)('drep.noName')
  );
}

/** The figure model from the public records, or null for an automatic voting option. */
export function drepOg(
  id: string,
  record: DRepRecord,
  figures: DRepFigures,
  participation: DRepParticipation | null,
  photo: string | null,
  locale: OgLocale = OG_DEFAULT_LOCALE,
): DRepOg | null {
  if (record.type === 'voting_option') return null;
  const name = drepDisplayName(record, locale);
  const changes =
    figures.summary.epochChanges?.epoch === figures.epoch
      ? figures.summary.epochChanges
      : null;
  let status: DRepStatus = 'inactive';
  if (record.retired) status = 'retired';
  else if (record.active) status = 'active';
  return {
    name,
    shortId: shortDRepId(id),
    status,
    votingPower: adaValue(record.voting_power, locale, 'short', 'headline'),
    epoch: figures.epoch,
    changes: changes ? { joined: changes.joined, left: changes.left } : null,
    participation: participationTile(participation, locale),
    photo,
  };
}

export function renderDRep(data: DRepOg, locale: OgLocale = OG_DEFAULT_LOCALE) {
  const t = ogText(locale);
  return ogFrame({
    section: t('drep'),
    children: [
      row(
        avatar({ name: data.name, src: data.photo }),
        column(
          statusChip(t(`drep.status.${data.status}`), TONE[data.status]),
          title(data.name, data.shortId),
        ),
      ),
      spacer(),
      row(
        figureSlot({
          label: t('drep.votingPower'),
          value: data.votingPower,
          note: t('epoch', { epoch: epochValue(data.epoch) }),
        }),
        figureSlot({
          label: t('drep.delegators'),
          value: data.changes
            ? `+${data.changes.joined} / −${data.changes.left}`
            : '—',
          note: t('drep.joinedLeft'),
        }),
        figureSlot({
          label: t('drep.participation'),
          ...data.participation,
        }),
      ),
    ],
  });
}

/** Where the worker reads public DRep records: the backend API. */
export type DRepReader = {
  record(id: string): Promise<DRepRecord | null>;
  figures(id: string): Promise<DRepFigures | null>;
  participation(id: string): Promise<DRepParticipation | null>;
  /** Inline photo, or null when there is none or it cannot be used. */
  photo(url: string): Promise<string | null>;
  /** The chain epoch, for the epoch-boundary sweep. */
  epoch(): Promise<number>;
  activeIds(): Promise<string[]>;
  /** Every registered DRep, retired ones included, for the backfill. */
  allIds(): Promise<string[]>;
};

const READ_TIMEOUT_MS = 15_000;
const PHOTO_TIMEOUT_MS = 10_000;
const LIST_PAGE_SIZE = 100;
/** Preview lists over 150 pages; a runaway pager stops here. */
const MAX_LIST_PAGES = 1000;
const PAGE_ATTEMPTS = 4;
/** The backend refuses every directory page for five seconds after a failed one. */
export const PAGE_RETRY_MS = 6_000;
/** A slow walk stops here: the watchers of the other types wait behind it. */
export const DIRECTORY_LIMIT_MS = 10 * 60_000;

const directoryRow = z.object({
  drepId: z.string(),
  retired: z.boolean(),
  metadata: z
    .object({ url: z.string().nullish(), hash: z.string().nullish() })
    .nullish(),
});
const directoryPage = z.object({
  data: z.array(directoryRow),
  totalPages: z.number().int().nonnegative(),
});
export type DirectoryDRep = z.infer<typeof directoryRow>;

/**
 * The backend's DRep directory, page by page; `filter` is its query. Throws
 * when it cannot be read to the end, so a partial list never passes as whole.
 */
export async function* drepDirectory(
  get: (path: string) => Promise<unknown>,
  filter: string,
): AsyncGenerator<DirectoryDRep[]> {
  const started = Date.now();
  // One failed page out of many must not throw away the whole walk.
  const read = async (page: number, attempt = 1) => {
    if (Date.now() - started > DIRECTORY_LIMIT_MS)
      throw new Error(`The DRep directory took too long, at page ${page}`);
    try {
      return directoryPage.parse(
        await get(`/dreps?${filter}&perPage=${LIST_PAGE_SIZE}&page=${page}`),
      );
    } catch (error) {
      if (attempt >= PAGE_ATTEMPTS) throw error;
      await new Promise((resolve) => setTimeout(resolve, PAGE_RETRY_MS));
      return read(page, attempt + 1);
    }
  };
  for (let page = 1; page <= MAX_LIST_PAGES; page++) {
    const { data, totalPages } = await read(page);
    yield data;
    if (page >= totalPages) return;
  }
  throw new Error(`The DRep directory has more than ${MAX_LIST_PAGES} pages`);
}

/**
 * Reads the backend's public API at `OG_SOURCE_API_URL` (the in-cluster
 * backend Service), so the image shows the same figures as the page. The
 * photo goes through the backend's `/dreps/media` proxy, as on the page.
 */
export function backendDRepReader(
  base = () => process.env.OG_SOURCE_API_URL,
  fetcher: typeof fetch = fetch,
): DRepReader {
  const root = () => {
    const value = base()?.replace(/\/$/, '');
    if (!value) throw new Error('OG_SOURCE_API_URL is not configured');
    return value;
  };
  const get = async (path: string) => {
    const response = await fetcher(`${root()}${path}`, {
      headers: { Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(READ_TIMEOUT_MS),
    });
    if (response.status === 404) return null;
    if (!response.ok)
      throw new Error(`GET ${path} answered ${response.status}`);
    return response.json() as Promise<unknown>;
  };
  const voter = (id: string) => `/dreps/${encodeURIComponent(id)}`;
  return {
    async record(id) {
      const body = await get(`${voter(id)}/voter`);
      return body === null ? null : drepRecord.parse(body);
    },
    async figures(id) {
      const body = await get(`${voter(id)}/activity/figures`);
      return body === null ? null : drepFigures.parse(body);
    },
    async participation(id) {
      const body = await get(`${voter(id)}/governance-participation`);
      return body === null ? null : drepParticipation.parse(body);
    },
    async photo(url) {
      try {
        const response = await fetcher(
          `${root()}/dreps/media?assetUrl=${encodeURIComponent(url)}`,
          { redirect: 'error', signal: AbortSignal.timeout(PHOTO_TIMEOUT_MS) },
        );
        if (!response.ok) return null;
        return await inlineImage(response);
      } catch {
        // A dead or slow photo host draws initials; the figures still render.
        return null;
      }
    },
    epoch: () => latestEpoch(get),
    activeIds: () => listIds('onChainStatus=active'),
    // Active, inactive and retired: every DRep has a public profile.
    allIds: () => listIds('includeRetired=true'),
  };

  async function listIds(filter: string) {
    const ids = new Set<string>();
    for await (const rows of drepDirectory(get, filter))
      for (const row of rows) {
        const id = canonicalDRepId(row.drepId);
        if (id) ids.add(id);
      }
    return [...ids];
  }
}

const photoUrl = (record: DRepRecord) =>
  typeof record.image_url === 'string' && record.image_url.trim()
    ? record.image_url.trim()
    : null;

export function drepType(reader: DRepReader = backendDRepReader()) {
  return defineOgType<DRepOg>({
    type: DREP_OG,
    async source(id) {
      // Another spelling of the id would store a second image for one DRep.
      if (canonicalDRepId(id) !== id) return null;
      const record = await reader.record(id);
      if (!record) return null;
      const url = photoUrl(record);
      const [figures, participation, photo] = await Promise.all([
        reader.figures(id),
        reader.participation(id),
        url ? reader.photo(url) : null,
      ]);
      if (!figures) return null;
      const model = (locale: OgLocale) =>
        drepOg(id, record, figures, participation, photo, locale);
      // Null for an automatic voting option, in every language alike.
      return model(OG_DEFAULT_LOCALE) && model;
    },
    // The photo is hashed by content, so a new picture at the same URL re-renders.
    hashInput: ({ photo, ...figures }) => ({
      ...figures,
      photo: photo ? createHash('sha256').update(photo).digest('hex') : null,
    }),
    cadence: {
      throttleMs: DREP_OG_THROTTLE_MS,
      // Checked hourly; the figures move once per epoch.
      sweep: {
        pattern: '20 * * * *',
        ids: () => reader.activeIds(),
        epoch: () => reader.epoch(),
      },
      // Never `frozen`: the sweep lists active DReps only, and a backfill must
      // still reach a retired DRep whose rate was unverified when it was drawn.
    },
    backfillIds: () => reader.allIds(),
    render: renderDRep,
  });
}
