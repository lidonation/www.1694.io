import {
  publicRuntimeSettingIds,
  resolvePublicRuntimeSetting,
  RUNTIME_CONFIG_SCHEMA,
  type PublicRuntimeConfig,
  type PublicRuntimeSettingId,
  type RuntimeConfigStatus,
  type RuntimeNetwork,
} from '../../../packages/runtime-config/src/runtime-settings.contract';

export type { PublicRuntimeConfig, PublicRuntimeSettingId };

/** Effective public settings for one render, shared by server and client. */
export interface RuntimeSettings {
  revision: number | null;
  status: RuntimeConfigStatus;
  values: Record<PublicRuntimeSettingId, boolean>;
}

const statuses: readonly RuntimeConfigStatus[] = [
  'env',
  'fresh',
  'stale',
  'degraded',
];

/** Strict parse of the backend projection; anything unexpected is rejected. */
export function parsePublicRuntimeConfig(
  input: unknown,
): PublicRuntimeConfig | null {
  if (typeof input !== 'object' || input === null) return null;
  const { schema, revision, status, overrides, ...rest } = input as Record<
    string,
    unknown
  >;
  if (Object.keys(rest).length > 0 || schema !== RUNTIME_CONFIG_SCHEMA)
    return null;
  if (
    revision !== null &&
    !(Number.isSafeInteger(revision) && (revision as number) > 0)
  )
    return null;
  if (!statuses.includes(status as RuntimeConfigStatus)) return null;
  if (
    typeof overrides !== 'object' ||
    overrides === null ||
    Array.isArray(overrides) ||
    Object.entries(overrides).some(
      ([id, value]) =>
        !publicRuntimeSettingIds.includes(id as PublicRuntimeSettingId) ||
        typeof value !== 'boolean',
    )
  )
    return null;
  return {
    schema: RUNTIME_CONFIG_SCHEMA,
    revision: revision as number | null,
    status: status as RuntimeConfigStatus,
    overrides: { ...(overrides as PublicRuntimeConfig['overrides']) },
  };
}

/** With no projection at all, deployment values are the only source. */
export const unavailableRuntimeConfig: PublicRuntimeConfig = {
  schema: RUNTIME_CONFIG_SCHEMA,
  revision: null,
  status: 'degraded',
  overrides: {},
};

/**
 * Resolves a projection against this server's deployment env, read at
 * request time rather than from build-time inlined placeholders.
 */
export function resolveRuntimeSettings(
  config: PublicRuntimeConfig,
  env: Readonly<Record<string, string | undefined>>,
  network: RuntimeNetwork,
): RuntimeSettings {
  return {
    revision: config.revision,
    status: config.status,
    values: Object.fromEntries(
      publicRuntimeSettingIds.map((id) => [
        id,
        resolvePublicRuntimeSetting(id, config, env, network),
      ]),
    ) as RuntimeSettings['values'],
  };
}
