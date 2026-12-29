/**
 * Runtime settings allowlist (#727), shared by the backend, the frontend and
 * the private CMS (`cms/src/runtime-settings.contract.ts` is a checked copy).
 * Keep it dependency-free: the frontend image copies this file on its own.
 *
 * A revision is a whole map of overrides. A key absent from a revision means
 * "inherit the deployment baseline"; an explicit `false` is an override.
 */

export const RUNTIME_CONFIG_SCHEMA = 1;

export const runtimeNetworks = ['preview', 'mainnet'] as const;
export type RuntimeNetwork = (typeof runtimeNetworks)[number];

/**
 * `switch`: the revision value replaces the baseline.
 * `pause`: the revision can only turn the workflow off; the effective value
 * is `baseline && value`, so deployment eligibility can never be bypassed.
 */
export type RuntimeSettingKind = 'switch' | 'pause';

/**
 * What a reader gets when it cannot confirm a current revision.
 * `last-known-good`: keep the newest validated revision, else the baseline.
 * `off`: stop once the snapshot is too old or unknown (outbound/write paths).
 */
export type RuntimeFailSafe = 'last-known-good' | 'off';

type Env = Readonly<Record<string, string | undefined>>;

/** The app whose deployment env holds a setting's baseline. */
export type RuntimeBaselineApp = 'backend' | 'frontend';

export interface RuntimeSettingDefinition {
  /** Matches the control id in docs/implementation/app-settings-inventory.json. */
  readonly id: string;
  readonly kind: RuntimeSettingKind;
  readonly failSafe: RuntimeFailSafe;
  readonly networks: readonly RuntimeNetwork[];
  /** Exposed to the frontend and browsers through the public projection. */
  readonly public: boolean;
  /**
   * Networks where a published value may override the deployment baseline.
   * Unset means every network in `networks`.
   */
  readonly overrideNetworks?: readonly RuntimeNetwork[];
  readonly owner: string;
  readonly description: string;
  /** The deployment value, read exactly as the current consumer reads it. */
  readonly baseline: (env: Env, network: RuntimeNetwork) => boolean;
  /**
   * `frontend` when only the frontend env carries the baseline. The backend
   * never resolves, prints or parity-checks such a setting, because its key
   * is absent there and would read as `false`. Defaults to `backend`.
   */
  readonly baselineApp?: RuntimeBaselineApp;
}

const exactlyTrue =
  (key: string) =>
  (env: Env): boolean =>
    env[key] === 'true';

const both = runtimeNetworks;

export const runtimeSettings = [
  {
    id: 'entity-claim-entry',
    kind: 'switch',
    failSafe: 'last-known-good',
    networks: both,
    public: true,
    owner: 'Entity registry',
    description:
      'Public claim entry and ownership UI. Confirmation access is separate.',
    baseline: exactlyTrue('ENTITY_CLAIMS_ENABLED'),
    baselineApp: 'frontend',
  },
  {
    id: 'sitemap',
    kind: 'switch',
    failSafe: 'last-known-good',
    networks: ['mainnet'],
    public: true,
    owner: 'Public web',
    description:
      'Sitemap emission. Canonical host, HTTPS and robots gates stay in code.',
    baseline: exactlyTrue('SITEMAP_ENABLED'),
    baselineApp: 'frontend',
  },
  {
    id: 'agent-tools',
    kind: 'switch',
    failSafe: 'last-known-good',
    networks: both,
    public: true,
    owner: 'Public web',
    description:
      'Tools for AI agents in the browser (WebMCP), and the Chrome trial token.',
    baseline: exactlyTrue('AGENT_TOOLS_ENABLED'),
    baselineApp: 'frontend',
  },
  {
    id: 'mcp-server',
    kind: 'switch',
    failSafe: 'last-known-good',
    networks: both,
    public: true,
    owner: 'Public web',
    description:
      'Tools for AI agents outside a browser (MCP), at /mcp on the API.',
    baseline: exactlyTrue('MCP_SERVER_ENABLED'),
  },
  {
    id: 'public-api',
    kind: 'switch',
    failSafe: 'last-known-good',
    networks: both,
    public: true,
    owner: 'Public web',
    description: "Data for other people's apps, at /v1 on the API.",
    baseline: exactlyTrue('PUBLIC_API_ENABLED'),
  },
  {
    id: 'treasury-drep-turnout',
    kind: 'switch',
    failSafe: 'last-known-good',
    networks: both,
    public: true,
    owner: 'Analytics',
    description:
      'Treasury DRep turnout panel and its backend history, as one decision.',
    baseline: exactlyTrue('TREASURY_DREP_TURNOUT_ENABLED'),
  },
  {
    id: 'delegation-count',
    kind: 'switch',
    failSafe: 'last-known-good',
    networks: both,
    public: false,
    owner: 'Analytics',
    description: 'Gateway delegation count series.',
    baseline: exactlyTrue('DELEGATION_COUNT_ENABLED'),
  },
  {
    id: 'delegation-sizes',
    kind: 'switch',
    failSafe: 'last-known-good',
    networks: both,
    public: false,
    owner: 'Analytics',
    description: 'Gateway delegation size-band series.',
    baseline: exactlyTrue('DELEGATION_SIZES_ENABLED'),
  },
  {
    id: 'delegation-movements',
    kind: 'switch',
    failSafe: 'last-known-good',
    networks: both,
    public: false,
    owner: 'Analytics',
    description: 'Gateway delegation movement series.',
    baseline: exactlyTrue('DELEGATION_MOVEMENTS_ENABLED'),
  },
  {
    id: 'delegation-stake',
    kind: 'switch',
    failSafe: 'last-known-good',
    networks: both,
    public: false,
    owner: 'Analytics',
    description: 'Gateway delegation stake series.',
    overrideNetworks: ['preview'],
    // The Preview alias applies only when the primary key is nullish.
    baseline: (env, network) =>
      (env.DELEGATION_STAKE_ENABLED ??
        (network === 'preview'
          ? env.PREVIEW_DELEGATION_STAKE_ENABLED
          : undefined)) === 'true',
  },
  {
    id: 'action-turnout-source',
    kind: 'switch',
    failSafe: 'last-known-good',
    networks: both,
    public: false,
    owner: 'Governance actions',
    description: 'Gateway turnout enrichment for governance actions.',
    overrideNetworks: ['preview'],
    baseline: exactlyTrue('GATEWAY_ACTION_TURNOUT'),
  },
  {
    id: 'activity-feed-cip179',
    kind: 'switch',
    failSafe: 'last-known-good',
    networks: both,
    public: false,
    owner: 'Activity feed',
    description: 'CIP-179 entries in the activity and governance feeds.',
    baseline: exactlyTrue('CIP179_FEED_ACTIVITY'),
  },
  {
    id: 'action-sentiment-read',
    kind: 'switch',
    failSafe: 'last-known-good',
    networks: both,
    public: false,
    owner: 'Voting Center',
    description: 'Action sentiment read projection. Voting is not affected.',
    baseline: exactlyTrue('ACTION_SENTIMENT_READ_ENABLED'),
  },
  {
    id: 'govtool-budget-archive',
    kind: 'switch',
    failSafe: 'last-known-good',
    networks: ['preview'],
    public: false,
    owner: 'Budget',
    description: 'GovTool budget archive reads on Preview.',
    baseline: exactlyTrue('GOVTOOL_BUDGET_ARCHIVE_ENABLED'),
  },
  {
    id: 'feedback-intake',
    kind: 'pause',
    failSafe: 'off',
    networks: both,
    public: false,
    owner: 'Community',
    description: 'Community feedback intake (writes to GitLab).',
    baseline: exactlyTrue('COMMUNITY_FEEDBACK_ENABLED'),
  },
  {
    id: 'feedback-mail',
    kind: 'pause',
    failSafe: 'off',
    networks: both,
    public: false,
    owner: 'Community',
    description: 'Feedback contact mail.',
    baseline: exactlyTrue('COMMUNITY_FEEDBACK_MAIL_ENABLED'),
  },
  {
    id: 'translation-intake',
    kind: 'pause',
    failSafe: 'off',
    networks: both,
    public: false,
    owner: 'Localization',
    description: 'Translation volunteer intake.',
    baseline: exactlyTrue('TRANSLATION_VOLUNTEERS_ENABLED'),
  },
  {
    id: 'adder-notifications',
    kind: 'pause',
    failSafe: 'off',
    networks: both,
    public: false,
    owner: 'Notifications',
    description: 'Adder webhook and Telegram notifications.',
    baseline: exactlyTrue('ADDER_NOTIFICATIONS_ENABLED'),
  },
  {
    id: 'entity-mail',
    kind: 'pause',
    failSafe: 'off',
    networks: both,
    public: false,
    owner: 'Entity registry',
    description: 'Entity message mail delivery.',
    baseline: exactlyTrue('ENTITY_MAIL_ENABLED'),
  },
  {
    id: 'claim-mail',
    kind: 'pause',
    failSafe: 'off',
    networks: both,
    public: false,
    owner: 'Entity registry',
    description: 'Entity claim confirmation mail.',
    baseline: exactlyTrue('CLAIM_MAIL_ENABLED'),
  },
] as const satisfies readonly RuntimeSettingDefinition[];

export type RuntimeSettingId = (typeof runtimeSettings)[number]['id'];
export type PublicRuntimeSettingId = Extract<
  (typeof runtimeSettings)[number],
  { public: true }
>['id'];

/** Settings the backend can resolve: their baseline is in the backend env. */
export type BackendRuntimeSettingId = Exclude<
  (typeof runtimeSettings)[number],
  { baselineApp: 'frontend' }
>['id'];

export type RuntimeSettingValues = Partial<Record<RuntimeSettingId, boolean>>;

export interface RuntimeConfigRevision {
  schema: typeof RUNTIME_CONFIG_SCHEMA;
  environment: RuntimeNetwork;
  revision: number;
  basedOn: number;
  publishedAt: string;
  reason: string;
  values: RuntimeSettingValues;
}

/** `env`: no runtime source configured; deployment values are authoritative. */
export type RuntimeConfigStatus = 'env' | 'fresh' | 'stale' | 'degraded';

/**
 * What the backend publishes for the frontend: the current revision's
 * overrides for public settings only. The frontend resolves them against its
 * own deployment env, because some public baselines (claim entry, sitemap)
 * exist only in the frontend environment.
 */
export interface PublicRuntimeConfig {
  schema: typeof RUNTIME_CONFIG_SCHEMA;
  revision: number | null;
  status: RuntimeConfigStatus;
  overrides: Partial<Record<PublicRuntimeSettingId, boolean>>;
}

const byId = new Map<string, RuntimeSettingDefinition>(
  runtimeSettings.map((setting) => [setting.id, setting]),
);

export function runtimeSetting(
  id: string,
): RuntimeSettingDefinition | undefined {
  return byId.get(id);
}

export const publicRuntimeSettingIds = runtimeSettings
  .filter((setting) => setting.public)
  .map((setting) => setting.id) as PublicRuntimeSettingId[];

/** True when `app`'s deployment env holds the setting's baseline. */
export function baselineIn(
  setting: RuntimeSettingDefinition,
  app: RuntimeBaselineApp,
): boolean {
  return (setting.baselineApp ?? 'backend') === app;
}

/** False where a published value is kept for history but has no effect. */
export function overridableOn(
  setting: RuntimeSettingDefinition,
  network: RuntimeNetwork,
): boolean {
  return (setting.overrideNetworks ?? setting.networks).includes(network);
}

export function isRuntimeNetwork(value: unknown): value is RuntimeNetwork {
  return runtimeNetworks.includes(value as RuntimeNetwork);
}

const MAX_REASON = 2000;

export type RevisionValidation =
  | { ok: true; revision: RuntimeConfigRevision }
  | { ok: false; errors: string[] };

/** Validates only the override map, for editors that build a revision. */
export function validateRuntimeValues(
  values: unknown,
  network: RuntimeNetwork,
): string[] {
  if (typeof values !== 'object' || values === null || Array.isArray(values))
    return ['values must be an object'];
  const errors: string[] = [];
  for (const [id, value] of Object.entries(values)) {
    const setting = byId.get(id);
    if (!setting) errors.push(`${id}: not an allowlisted setting`);
    else if (typeof value !== 'boolean')
      errors.push(`${id}: must be true or false`);
    else if (!setting.networks.includes(network))
      errors.push(`${id}: not editable on ${network}`);
  }
  return errors;
}

/** Strict structural check of a revision received from (or written to) the CMS. */
export function validateRuntimeRevision(
  input: unknown,
  network: RuntimeNetwork,
): RevisionValidation {
  if (typeof input !== 'object' || input === null || Array.isArray(input))
    return { ok: false, errors: ['revision must be an object'] };
  const candidate = input as Record<string, unknown>;
  const errors: string[] = [];
  const allowed = new Set([
    'schema',
    'environment',
    'revision',
    'basedOn',
    'publishedAt',
    'reason',
    'values',
  ]);
  for (const key of Object.keys(candidate))
    if (!allowed.has(key)) errors.push(`${key}: unexpected field`);
  if (candidate.schema !== RUNTIME_CONFIG_SCHEMA)
    errors.push(`schema: expected ${RUNTIME_CONFIG_SCHEMA}`);
  if (candidate.environment !== network)
    errors.push(`environment: expected ${network}`);
  const revision = candidate.revision;
  if (!Number.isSafeInteger(revision) || (revision as number) < 1)
    errors.push('revision: must be a positive integer');
  const basedOn = candidate.basedOn;
  if (
    !Number.isSafeInteger(basedOn) ||
    (basedOn as number) < 0 ||
    (Number.isSafeInteger(revision) &&
      (basedOn as number) >= (revision as number))
  )
    errors.push('basedOn: must be an earlier revision');
  const publishedAt = candidate.publishedAt;
  if (
    typeof publishedAt !== 'string' ||
    Number.isNaN(Date.parse(publishedAt)) ||
    new Date(publishedAt).toISOString() !== publishedAt
  )
    errors.push('publishedAt: must be an ISO-8601 UTC timestamp');
  const reason = candidate.reason;
  if (
    typeof reason !== 'string' ||
    reason.trim().length === 0 ||
    reason.length > MAX_REASON
  )
    errors.push(`reason: required, at most ${MAX_REASON} characters`);
  errors.push(...validateRuntimeValues(candidate.values, network));
  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    revision: {
      schema: RUNTIME_CONFIG_SCHEMA,
      environment: network,
      revision: revision as number,
      basedOn: basedOn as number,
      publishedAt: publishedAt as string,
      reason: reason as string,
      values: { ...(candidate.values as RuntimeSettingValues) },
    },
  };
}

export interface RuntimeResolution {
  /** Newest validated revision, or null when none is known. */
  revision: RuntimeConfigRevision | null;
  /** True when the store answered and holds no revision at all. */
  neverPublished: boolean;
  /** Milliseconds since a source confirmed this revision was current. */
  ageMs: number | null;
  staleAfterMs: number;
  failSafeAfterMs: number;
  /** False when no runtime source is configured (deployment values only). */
  sourceConfigured: boolean;
}

export function runtimeStatus(
  resolution: RuntimeResolution,
): RuntimeConfigStatus {
  if (!resolution.sourceConfigured) return 'env';
  if (resolution.revision === null && !resolution.neverPublished)
    return 'degraded';
  if (resolution.ageMs === null) return 'stale';
  return resolution.ageMs > resolution.staleAfterMs ? 'stale' : 'fresh';
}

/**
 * The single resolution rule every reader uses, so the backend gate, the
 * server render and the browser see the same value for the same revision.
 */
export function resolveRuntimeSetting(
  setting: RuntimeSettingDefinition,
  resolution: RuntimeResolution,
  env: Env,
  network: RuntimeNetwork,
): boolean {
  if (!setting.networks.includes(network)) return false;
  const baseline = setting.baseline(env, network);
  if (!resolution.sourceConfigured || !overridableOn(setting, network))
    return baseline;

  const confirmed =
    resolution.ageMs !== null && resolution.ageMs <= resolution.failSafeAfterMs;
  const known = resolution.revision !== null || resolution.neverPublished;
  if (setting.failSafe === 'off' && !(confirmed && known)) return false;
  if (!resolution.revision) return baseline;

  const override = resolution.revision.values[setting.id as RuntimeSettingId];
  if (override === undefined) return baseline;
  return setting.kind === 'pause' ? baseline && override : override;
}

export function publicRuntimeOverrides(
  revision: RuntimeConfigRevision | null,
  network: RuntimeNetwork,
): PublicRuntimeConfig['overrides'] {
  const overrides: PublicRuntimeConfig['overrides'] = {};
  if (!revision) return overrides;
  for (const id of publicRuntimeSettingIds) {
    const value = revision.values[id];
    const setting = byId.get(id);
    if (value !== undefined && setting?.networks.includes(network))
      overrides[id] = value;
  }
  return overrides;
}

/**
 * Effective value of a public setting from a projection. Public settings are
 * `switch` / `last-known-good` (asserted in tests), so this matches
 * `resolveRuntimeSetting` for the same revision and env.
 */
export function resolvePublicRuntimeSetting(
  id: PublicRuntimeSettingId,
  config: PublicRuntimeConfig,
  env: Env,
  network: RuntimeNetwork,
): boolean {
  const setting = byId.get(id);
  if (!setting?.networks.includes(network)) return false;
  return config.overrides[id] ?? setting.baseline(env, network);
}

/**
 * Settings whose published value differs from `app`'s deployment baseline.
 * Settings whose baseline lives in the other app's env, or whose published
 * value has no effect on this network, are not compared.
 */
export function divergentFromBaseline(
  revision: RuntimeConfigRevision | null,
  env: Env,
  network: RuntimeNetwork,
  app: RuntimeBaselineApp,
): RuntimeSettingId[] {
  if (!revision) return [];
  return runtimeSettings
    .filter((setting) => {
      const override = revision.values[setting.id];
      return (
        override !== undefined &&
        baselineIn(setting, app) &&
        overridableOn(setting, network) &&
        override !== setting.baseline(env, network)
      );
    })
    .map((setting) => setting.id);
}

/**
 * The reviewed starting revision: every applicable setting whose baseline
 * `app` can read, at that baseline. The rest stay absent and so inherit their
 * own app's deployment value.
 */
export function baselineValues(
  env: Env,
  network: RuntimeNetwork,
  app: RuntimeBaselineApp,
): RuntimeSettingValues {
  const values: RuntimeSettingValues = {};
  for (const setting of runtimeSettings)
    if (
      baselineIn(setting, app) &&
      (setting.networks as readonly RuntimeNetwork[]).includes(network)
    )
      values[setting.id] = setting.baseline(env, network);
  return values;
}
