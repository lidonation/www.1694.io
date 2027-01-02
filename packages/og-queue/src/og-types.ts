/**
 * The OG type registry's names (#803): every public object type that has a
 * rendered preview image. The queue worker renders, the /og endpoint serves
 * and the page metadata helper links only these. Dependency-free so the
 * frontend can import this file directly.
 *
 * Adding a type: write its definition in
 * `queue-backend/src/og-images/types/<type>.ts`, list it in that folder's
 * index, and add its name here. The worker refuses to boot when the two lists
 * disagree, so a type can never be rendered but not served, or the reverse.
 * Give it `backfillIds` and a row in docs/og-images.md's cadence table.
 */
export const OG_TYPE_NAMES = [
  'governance-action',
  'governance-action-work',
  'budget-proposal',
  'drep',
  'survey',
  'funded-entity',
  'voter',
  'note',
  'section',
] as const satisfies readonly string[];

export type OgTypeName = (typeof OG_TYPE_NAMES)[number];

/**
 * Governance actions (#794): a tally or status change queues a render that
 * runs after this delay, so a live action re-renders at most every 15 minutes.
 * The change watcher and the type's hourly sweep both use it.
 */
export const GOVERNANCE_ACTION_OG_THROTTLE_MS = 15 * 60_000;

/**
 * The Work done tab of a funded action (#980): drawn when the action is
 * enacted, held five minutes, and then with the daily sweep.
 */
export const GOVERNANCE_ACTION_WORK_OG_THROTTLE_MS = 5 * 60_000;

/**
 * Budget proposals (#796): a ballot or status change on the linked action
 * queues a render held this long, so an open ballot re-renders at most hourly.
 */
export const BUDGET_PROPOSAL_OG_THROTTLE_MS = 60 * 60_000;

/**
 * DRep profiles (#795): a name, photo, metadata or retirement change renders
 * almost at once; the minute only collapses a burst into one render. The
 * figures themselves refresh once per epoch.
 */
export const DREP_OG_THROTTLE_MS = 60_000;

/**
 * Surveys (#797): a new response queues a render that runs after this delay,
 * so an open survey re-renders at most every 15 minutes.
 */
export const SURVEY_OG_THROTTLE_MS = 15 * 60_000;

/**
 * Treasury-funded entities and MBO groups (#798): a profile edit or a newly
 * enacted payout queues a render held five minutes, so an editing session
 * or a batch of enactments collapses into one render. Payouts are swept daily.
 */
export const FUNDED_ENTITY_OG_THROTTLE_MS = 5 * 60_000;

/**
 * Voter pages (#799): the backend queues a render when it serves a voter
 * whose delegation changed, held a minute so a burst collapses into one; the
 * stake figure refreshes with the once-per-epoch sweep of stored voters.
 */
export const VOTER_OG_THROTTLE_MS = 60_000;

/**
 * Public DRep notes (#800): a publish, edit, visibility change or deletion
 * queues a render held a minute, so a burst of saves renders once. There is
 * no sweep; a note that is no longer public loses its stored image.
 */
export const NOTE_OG_THROTTLE_MS = 60_000;

/** Same shape as the queue's type names and the endpoint's `:type` segment. */
export const OG_TYPE_PATTERN = /^[a-z][a-z0-9-]{0,39}$/;

/** Site languages with their own image; the first is the default. */
export const OG_LOCALES = ['en', 'de', 'ja', 'sw', 'zh', 'vi'] as const;
export type OgLocale = (typeof OG_LOCALES)[number];
export const OG_DEFAULT_LOCALE: OgLocale = OG_LOCALES[0];

export const isOgLocale = (value: unknown): value is OgLocale =>
  OG_LOCALES.some((locale) => locale === value);

/**
 * Public path of one rendered image; the /og endpoint serves exactly this.
 * A translated image names its language (`<hash>.ja.png`), so an outdated
 * link still leads to the current image in the same language.
 */
export const ogImagePath = (
  type: string,
  id: string,
  hash: string,
  locale: OgLocale = OG_DEFAULT_LOCALE,
) =>
  `/og/${type}/${encodeURIComponent(id)}/${hash}${
    locale === OG_DEFAULT_LOCALE ? '' : `.${locale}`
  }.png`;

/**
 * Check a worker's registered definitions against the shared names: every
 * definition is named here and every name has a definition, once each.
 */
export function assertOgTypesMatch(
  registered: readonly string[],
  names: readonly string[] = OG_TYPE_NAMES,
) {
  const missing = names.filter((name) => !registered.includes(name));
  const unlisted = registered.filter((name) => !names.includes(name));
  const repeated = registered.filter(
    (name, index) => registered.indexOf(name) !== index,
  );
  const malformed = [...names, ...registered].filter(
    (name, index, all) =>
      !OG_TYPE_PATTERN.test(name) && all.indexOf(name) === index,
  );
  const problems = [
    malformed.length && `not a valid type name: ${malformed.join(', ')}`,
    missing.length && `no definition for ${missing.join(', ')}`,
    unlisted.length && `not in OG_TYPE_NAMES: ${unlisted.join(', ')}`,
    repeated.length && `registered twice: ${repeated.join(', ')}`,
  ].filter(Boolean);
  if (problems.length)
    throw new Error(`OG type registry mismatch: ${problems.join('; ')}`);
}
