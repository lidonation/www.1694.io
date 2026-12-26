import { bech32 } from 'bech32';
import { z } from 'zod';
import {
  adaValue,
  avatar,
  column,
  figureSlot,
  ogFrame,
  row,
  spacer,
  statusChip,
  title,
  truncate,
  type OgTone,
} from '../kit';
import { ogText, type OgText } from '../og-text';
import { defineOgType } from '../og-type';
import {
  VOTER_OG_THROTTLE_MS,
  OG_DEFAULT_LOCALE,
  type OgLocale,
} from '../queue';
import { latestEpoch, sourceApi } from './governance-action';

/**
 * Voter page preview images (#799), drawn to the Penpot board "OG — Voter"
 * (#790): an ADA mark, the delegation status, the short stake address over
 * who it delegates to, then the delegation target and the live stake.
 * Figures come from `GET /voters/:stakeAddress`, the record the page reads.
 *
 * The backend queues a render when it serves a voter whose delegation it has
 * not seen, and re-renders every stored voter once per epoch (5 days); see
 * backend/src/og-images/voter-og.watch.ts. A stake address the API does not
 * know renders nothing, so the page keeps the branded card.
 */

export const VOTER_OG = 'voter';

type DelegationKind =
  'drep' | 'always_abstain' | 'always_no_confidence' | 'none';

/** Chip colour by delegation; the words are in `../messages`. */
const TONE: Record<DelegationKind, OgTone> = {
  drep: 'ok',
  always_abstain: 'info',
  always_no_confidence: 'warn',
  none: 'bad',
};

/** The slice of `GET /voters/:id` the image shows. */
export const voterRecord = z.object({
  stake_address: z.string().nullish(),
  total_stake: z.number().nullable(),
  current_delegation: z.object({
    kind: z.enum(['drep', 'always_abstain', 'always_no_confidence', 'none']),
    drep_id: z.string().nullable(),
    source: z.string(),
  }),
  delegationHistory: z.array(
    z.object({
      drep_id: z.string().optional(),
      drep_name: z.string().optional(),
      is_current: z.boolean(),
    }),
  ),
});
export type VoterRecord = z.infer<typeof voterRecord>;

/** Exactly what the image draws; the hash covers this and nothing else. */
export type VoterOg = {
  /** `stake1u8kq…v3n7d`. */
  shortAddress: string;
  kind: DelegationKind;
  /** DRep name, short DRep ID, the automatic option's name, or null. */
  target: string | null;
  /** Formatted as printed, so stake noise below the shown digits never re-renders. */
  stake: string;
};

/**
 * The bech32 spelling of a reward (stake) address, or null for anything else.
 * The page and the backend key a voter by this spelling, so another spelling
 * would store a second image for one voter.
 */
export function canonicalStakeAddress(id: string): string | null {
  try {
    const decoded = bech32.decode(id, 200);
    const bytes = bech32.fromWords(decoded.words);
    if (bytes.length !== 29) return null;
    const header = bytes[0];
    if (header >> 4 !== 0xe && header >> 4 !== 0xf) return null;
    const prefix = (header & 0x0f) === 1 ? 'stake' : 'stake_test';
    const spelled = bech32.encode(prefix, bech32.toWords(bytes), 200);
    return spelled === id ? spelled : null;
  } catch {
    return null;
  }
}

export const shortStakeAddress = (id: string) =>
  id.length <= 20 ? id : `${id.slice(0, 10)}…${id.slice(-5)}`;

/** A DRep ID as the voter page shortens it. */
const shortDRepId = (id: string) =>
  id.length > 24 ? `${id.slice(0, 10)}…${id.slice(-6)}` : id;

/**
 * The figure model, or null when the record is not this voter's. Throws when
 * the delegation could not be read, so the job retries and the last image
 * stays rather than claiming the voter is not delegated.
 */
export function voterOg(
  id: string,
  record: VoterRecord,
  locale: OgLocale = OG_DEFAULT_LOCALE,
): VoterOg | null {
  if (record.stake_address !== id) return null;
  const { kind, drep_id, source } = record.current_delegation;
  if (source === 'unavailable')
    throw new Error(`Delegation of ${id} is unavailable`);
  let target: string | null =
    kind === 'always_abstain' || kind === 'always_no_confidence'
      ? ogText(locale)(`voter.target.${kind}`)
      : null;
  if (kind === 'drep' && drep_id) {
    const current = record.delegationHistory.find(
      (entry) => entry.is_current && entry.drep_id === drep_id,
    );
    target = current?.drep_name?.trim() || shortDRepId(drep_id);
  }
  return {
    shortAddress: shortStakeAddress(id),
    kind,
    target,
    stake: adaValue(record.total_stake, locale, 'short', 'headline'),
  };
}

const subtitle = ({ kind, target }: VoterOg, t: OgText) =>
  kind === 'none' || !target
    ? t('voter.notDelegated')
    : t('voter.delegatedTo', { target });

export function renderVoter(
  data: VoterOg,
  locale: OgLocale = OG_DEFAULT_LOCALE,
) {
  const t = ogText(locale);
  return ogFrame({
    section: t('voter'),
    children: [
      row(
        // The board's ADA mark: a voter has no name or photo to show.
        avatar({ name: data.shortAddress, glyph: '₳' }),
        column(
          statusChip(t(`voter.status.${data.kind}`), TONE[data.kind]),
          title(data.shortAddress, truncate(subtitle(data, t), 60)),
        ),
      ),
      spacer(),
      row(
        figureSlot({
          label: t('voter.delegationTarget'),
          value: data.target ? truncate(data.target, 24) : '—',
        }),
        figureSlot({ label: t('voter.stake'), value: data.stake }),
      ),
    ],
  });
}

/** Where the worker reads public voter records: the backend API. */
export type VoterReader = {
  record(id: string): Promise<VoterRecord | null>;
  epoch(): Promise<number>;
};

const READ_TIMEOUT_MS = 15_000;
/** Same header the backend voter endpoint checks (`voter.controller.ts`). */
export const OG_RENDER_HEADER = 'x-og-render';

/** Reads `GET /voters/:id` at `OG_SOURCE_API_URL`, the in-cluster backend. */
export function backendVoterReader(
  base = () => process.env.OG_SOURCE_API_URL,
  fetcher: typeof fetch = fetch,
): VoterReader {
  return {
    epoch: () => latestEpoch(sourceApi(base, fetcher)),
    async record(id) {
      const root = base()?.replace(/\/$/, '');
      if (!root) throw new Error('OG_SOURCE_API_URL is not configured');
      const path = `/voters/${encodeURIComponent(id)}`;
      const response = await fetcher(`${root}${path}`, {
        // Tells the voter endpoint this read is a render, not a visit, so it
        // does not queue the same voter again.
        headers: { Accept: 'application/json', [OG_RENDER_HEADER]: '1' },
        redirect: 'error',
        signal: AbortSignal.timeout(READ_TIMEOUT_MS),
      });
      if (response.status === 404) return null;
      if (!response.ok)
        throw new Error(`GET ${path} answered ${response.status}`);
      return voterRecord.parse(await response.json());
    },
  };
}

export function voterType(reader: VoterReader = backendVoterReader()) {
  return defineOgType<VoterOg>({
    type: VOTER_OG,
    async source(id) {
      if (canonicalStakeAddress(id) !== id) return null;
      const record = await reader.record(id);
      if (!record || !voterOg(id, record)) return null;
      return (locale) => voterOg(id, record, locale);
    },
    hashInput: (data) => data,
    cadence: {
      // The backend queues a render when it serves a changed delegation; the
      // minute only collapses a burst into one render.
      throttleMs: VOTER_OG_THROTTLE_MS,
      // Checked hourly: the stake moves once per epoch, for voters with a stored image.
      sweep: { pattern: '35 * * * *', epoch: () => reader.epoch() },
    },
    render: renderVoter,
  });
}
