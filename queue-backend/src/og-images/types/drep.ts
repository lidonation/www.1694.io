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
import { defineOgType } from '../og-type';
import { DREP_OG_THROTTLE_MS } from '../queue';

/**
 * DRep profile preview images (#795), drawn to the Penpot boards "OG — DRep
 * profile" and "OG — DRep profile — long name" (#790): avatar, status chip,
 * name over the short DRep ID, then voting power, delegators who joined and
 * left this epoch, and participation. Figures come from the same public
 * records the profile page reads.
 */

export const DREP_OG = 'drep';

type DRepStatus = 'active' | 'inactive' | 'retired';
const STATUS: Record<DRepStatus, { label: string; tone: OgTone }> = {
  active: { label: 'Active', tone: 'ok' },
  inactive: { label: 'Inactive', tone: 'warn' },
  retired: { label: 'Retired', tone: 'bad' },
};
/** The page's own fallback (`profilePublic.noName` in en.json). */
const NO_NAME = 'No name provided';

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

const participationFormat = new Intl.NumberFormat('en', {
  style: 'percent',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * The participation tile. Without a rate it says why, as `ProfileParticipation`
 * does on the profile page: a bare dash beside a large voting power reads as
 * "never votes".
 */
function participationTile(
  participation: DRepParticipation | null,
): DRepOg['participation'] {
  if (typeof participation?.rate === 'number' && !participation.reason)
    return {
      value: participationFormat.format(participation.rate / 100),
      note: 'since registration',
    };
  switch (participation?.reason) {
    case 'history_unverified':
      return { value: 'Checking history', note: 'no rate yet' };
    case 'no_closed_actions':
      return { value: 'None yet', note: 'no closed actions' };
    default:
      return { value: 'Not available', note: 'since registration' };
  }
}

/** The name the profile page shows: metadata given name, then the gateway name. */
export function drepDisplayName(record: DRepRecord) {
  const body = record.metadata?.json_metadata?.body;
  return (
    [body?.givenName, body?.dRepName, record.drep_name]
      .map(nameText)
      .find(Boolean) ?? NO_NAME
  );
}

/** The figure model from the public records, or null for an automatic voting option. */
export function drepOg(
  id: string,
  record: DRepRecord,
  figures: DRepFigures,
  participation: DRepParticipation | null,
  photo: string | null,
): DRepOg | null {
  if (record.type === 'voting_option') return null;
  const name = drepDisplayName(record);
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
    votingPower: adaValue(record.voting_power, 'en', 'short', 'headline'),
    epoch: figures.epoch,
    changes: changes ? { joined: changes.joined, left: changes.left } : null,
    participation: participationTile(participation),
    photo,
  };
}

export function renderDRep(data: DRepOg) {
  const status = STATUS[data.status];
  return ogFrame({
    section: 'DRep profile',
    children: [
      row(
        avatar({ name: data.name, src: data.photo }),
        column(
          statusChip(status.label, status.tone),
          title(data.name, data.shortId),
        ),
      ),
      spacer(),
      row(
        figureSlot({
          label: 'Voting power',
          value: data.votingPower,
          note: `epoch ${epochValue(data.epoch)}`,
        }),
        figureSlot({
          label: 'Delegators this epoch',
          value: data.changes
            ? `+${data.changes.joined} / −${data.changes.left}`
            : '—',
          note: 'joined / left',
        }),
        figureSlot({
          label: 'Participation',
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
/** A profile photo bigger than this draws initials instead. */
export const MAX_PHOTO_BYTES = 1_000_000;
const LIST_PAGE_SIZE = 100;
/** A runaway pager stops here: 100 pages is 10,000 DReps. */
const MAX_LIST_PAGES = 100;

/** Wider or taller than this draws initials: decoding it would cost far more than its bytes. */
export const MAX_PHOTO_SIDE = 2048;

/** Pixel size from a PNG IHDR or a JPEG start-of-frame; null when unreadable. */
export function photoSide(bytes: Uint8Array, mime: string): number | null {
  const view = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (mime === 'image/png')
    return view.length >= 24
      ? Math.max(view.readUInt32BE(16), view.readUInt32BE(20))
      : null;
  let at = 2;
  while (at + 9 < view.length) {
    if (view[at] !== 0xff) return null;
    const marker = view[at + 1];
    if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      ![0xc4, 0xc8, 0xcc].includes(marker)
    )
      return Math.max(view.readUInt16BE(at + 5), view.readUInt16BE(at + 7));
    at += 2 + view.readUInt16BE(at + 2);
  }
  return null;
}

/** PNG or JPEG by its magic bytes; satori draws nothing else reliably. */
export function photoMime(bytes: Uint8Array): string | null {
  if (
    bytes.length > 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  )
    return 'image/png';
  if (
    bytes.length > 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  )
    return 'image/jpeg';
  return null;
}

/** Reads a body up to `max` bytes; null when it is larger. */
async function readCapped(response: Response, max: number) {
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > max) return null;
  if (!response.body) return null;
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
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
  const page = z.object({
    data: z.array(
      z.object({ drepId: z.string().optional(), view: z.string().optional() }),
    ),
    totalPages: z.number().int().nonnegative(),
  });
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
        const bytes = await readCapped(response, MAX_PHOTO_BYTES);
        const mime = bytes && photoMime(bytes);
        if (!mime) return null;
        const side = photoSide(bytes, mime);
        if (side === null || side < 1 || side > MAX_PHOTO_SIDE) return null;
        return `data:${mime};base64,${bytes.toString('base64')}`;
      } catch {
        // A dead or slow photo host draws initials; the figures still render.
        return null;
      }
    },
    async epoch() {
      const body = z
        .object({ epoch: z.number().int().nonnegative() })
        .parse(await get('/dreps/epochs/latest/parameters'));
      return body.epoch;
    },
    activeIds: () => listIds('onChainStatus=active'),
    // Active, inactive and retired: every DRep has a public profile.
    allIds: () => listIds('includeRetired=true'),
  };

  async function listIds(filter: string) {
    const ids = new Set<string>();
    for (let current = 1; current <= MAX_LIST_PAGES; current++) {
      const body = await get(
        `/dreps?${filter}&perPage=${LIST_PAGE_SIZE}&page=${current}`,
      );
      if (body === null) break;
      const parsed = page.parse(body);
      for (const row of parsed.data) {
        const id = canonicalDRepId(row.drepId ?? row.view ?? '');
        if (id) ids.add(id);
      }
      if (current >= parsed.totalPages) break;
    }
    return [...ids];
  }
}

const photoUrl = (record: DRepRecord) =>
  typeof record.image_url === 'string' && record.image_url.trim()
    ? record.image_url.trim()
    : null;

/**
 * The epoch-boundary sweep: checked hourly, it lists active DReps only on the
 * first check that sees a new epoch. A worker restart sweeps once more; a
 * render whose figures did not move is then skipped by its hash.
 */
export function epochSweep(reader: Pick<DRepReader, 'epoch' | 'activeIds'>) {
  let swept: number | null = null;
  return async () => {
    const epoch = await reader.epoch();
    if (epoch === swept) return [];
    const ids = await reader.activeIds();
    swept = epoch;
    return ids;
  };
}

export function drepType(reader: DRepReader = backendDRepReader()) {
  return defineOgType<DRepOg>({
    type: DREP_OG,
    async load(id) {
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
      return drepOg(id, record, figures, participation, photo);
    },
    // The photo is hashed by content, so a new picture at the same URL re-renders.
    hashInput: ({ photo, ...figures }) => ({
      ...figures,
      photo: photo ? createHash('sha256').update(photo).digest('hex') : null,
    }),
    cadence: {
      throttleMs: DREP_OG_THROTTLE_MS,
      sweep: { pattern: '20 * * * *', ids: epochSweep(reader) },
      // Never `frozen`: the sweep lists active DReps only, and a backfill must
      // still reach a retired DRep whose rate was unverified when it was drawn.
    },
    backfillIds: () => reader.allIds(),
    render: renderDRep,
  });
}
