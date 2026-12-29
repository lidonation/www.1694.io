import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import {
  baselineValues,
  divergentFromBaseline,
  publicRuntimeOverrides,
  publicRuntimeSettingIds,
  resolvePublicRuntimeSetting,
  resolveRuntimeSetting,
  runtimeSetting,
  runtimeSettings,
  runtimeStatus,
  validateRuntimeRevision,
  type RuntimeConfigRevision,
  type RuntimeResolution,
} from './runtime-settings.contract';

const repo = join(__dirname, '../../..');

const revision = (
  values: RuntimeConfigRevision['values'],
  overrides: Partial<RuntimeConfigRevision> = {},
): RuntimeConfigRevision => ({
  schema: 1,
  environment: 'preview',
  revision: 2,
  basedOn: 1,
  publishedAt: '2026-12-17T20:00:00.000Z',
  reason: 'Pilot on Preview',
  values,
  ...overrides,
});

const resolution = (
  overrides: Partial<RuntimeResolution> = {},
): RuntimeResolution => ({
  revision: null,
  neverPublished: false,
  ageMs: 1_000,
  staleAfterMs: 120_000,
  failSafeAfterMs: 600_000,
  sourceConfigured: true,
  ...overrides,
});

const setting = (id: string) => {
  const found = runtimeSetting(id);
  if (!found) throw new Error(`missing ${id}`);
  return found;
};

describe('allowlist coverage', () => {
  const inventory = JSON.parse(
    readFileSync(
      join(repo, 'docs/implementation/app-settings-inventory.json'),
      'utf8',
    ),
  ) as { controls: { id: string; disposition: string; keys: string[] }[] };

  test('registers exactly the live candidates of the inventory', () => {
    const live = inventory.controls
      .filter((control) => control.disposition === 'live')
      .map((control) => control.id)
      .sort();
    expect(runtimeSettings.map((s) => s.id).sort()).toEqual(live);
  });

  test('never makes deploy-managed or retired controls editable', () => {
    const locked = inventory.controls.filter((c) => c.disposition !== 'live');
    for (const control of locked)
      expect(runtimeSetting(control.id)).toBeUndefined();
  });

  test('keeps the CMS copy of the contract identical', () => {
    const read = (path: string) => readFileSync(join(repo, path), 'utf8');
    expect(read('cms/src/runtime-settings.contract.ts')).toBe(
      read('packages/runtime-config/src/runtime-settings.contract.ts'),
    );
  });

  test('exposes only frontend settings in the public projection', () => {
    expect(publicRuntimeSettingIds.sort()).toEqual([
      'agent-tools',
      'entity-claim-entry',
      'mcp-server',
      'public-api',
      'sitemap',
      'treasury-drep-turnout',
    ]);
  });

  test('public settings are plain switches that keep the last known good value', () => {
    // The frontend resolves public settings from overrides alone; that is
    // only equivalent to the backend rule for this kind and fail-safe.
    for (const id of publicRuntimeSettingIds)
      expect(setting(id)).toMatchObject({
        kind: 'switch',
        failSafe: 'last-known-good',
      });
  });

  test('outbound and write paths are pause-only and fail closed', () => {
    for (const id of [
      'feedback-intake',
      'feedback-mail',
      'translation-intake',
      'adder-notifications',
      'entity-mail',
      'claim-mail',
    ]) {
      expect(setting(id)).toMatchObject({ kind: 'pause', failSafe: 'off' });
    }
  });
});

describe('baseline parity with the current env readers', () => {
  const inputs = [undefined, '', 'true', 'TRUE', 'false', '1', ' true'];

  test.each(
    runtimeSettings.filter((s) => s.id !== 'delegation-stake').map((s) => s.id),
  )('%s is on only for exactly "true"', (id) => {
    const key = (
      JSON.parse(
        readFileSync(
          join(repo, 'docs/implementation/app-settings-inventory.json'),
          'utf8',
        ),
      ) as { controls: { id: string; keys: string[] }[] }
    ).controls.find((c) => c.id === id).keys[0];
    for (const value of inputs) {
      expect(setting(id).baseline({ [key]: value }, 'mainnet')).toBe(
        value === 'true',
      );
    }
  });

  test('delegation stake uses the Preview alias only when the primary is nullish', () => {
    const stake = setting('delegation-stake');
    const alias = { PREVIEW_DELEGATION_STAKE_ENABLED: 'true' };
    expect(stake.baseline(alias, 'preview')).toBe(true);
    expect(stake.baseline(alias, 'mainnet')).toBe(false);
    expect(
      stake.baseline(
        { ...alias, DELEGATION_STAKE_ENABLED: 'false' },
        'preview',
      ),
    ).toBe(false);
    expect(
      stake.baseline({ ...alias, DELEGATION_STAKE_ENABLED: '' }, 'preview'),
    ).toBe(false);
    expect(
      stake.baseline({ DELEGATION_STAKE_ENABLED: 'true' }, 'mainnet'),
    ).toBe(true);
  });

  test('a baseline revision reproduces every deployment value', () => {
    const env = {
      TREASURY_DREP_TURNOUT_ENABLED: 'true',
      DELEGATION_COUNT_ENABLED: 'true',
      PREVIEW_DELEGATION_STAKE_ENABLED: 'true',
      CLAIM_MAIL_ENABLED: 'true',
    };
    const seeded = revision(baselineValues(env, 'preview', 'backend'));
    expect(divergentFromBaseline(seeded, env, 'preview', 'backend')).toEqual(
      [],
    );
    for (const s of runtimeSettings) {
      expect(
        resolveRuntimeSetting(
          s,
          resolution({ revision: seeded }),
          env,
          'preview',
        ),
      ).toBe(
        (s.networks as readonly string[]).includes('preview') &&
          s.baseline(env, 'preview'),
      );
    }
    expect(baselineValues(env, 'preview', 'backend')).not.toHaveProperty(
      'sitemap',
    );
    expect(baselineValues(env, 'mainnet', 'backend')).not.toHaveProperty(
      'govtool-budget-archive',
    );
  });

  test('frontend-only baselines are never seeded or parity-checked from the backend env', () => {
    // The backend env has no ENTITY_CLAIMS_ENABLED or
    // SITEMAP_ENABLED, so it would read both as false and pin them off.
    const backendEnv = { CLAIM_MAIL_ENABLED: 'true' };
    const frontendEnv = {
      ENTITY_CLAIMS_ENABLED: 'true',
      SITEMAP_ENABLED: 'true',
    };
    const seeded = baselineValues(backendEnv, 'mainnet', 'backend');
    expect(seeded).not.toHaveProperty('sitemap');
    expect(seeded).not.toHaveProperty('entity-claim-entry');
    expect(seeded).toMatchObject({ 'claim-mail': true });

    const pinnedOff = revision(
      { sitemap: false, 'entity-claim-entry': false },
      { environment: 'mainnet' },
    );
    expect(
      divergentFromBaseline(pinnedOff, backendEnv, 'mainnet', 'backend'),
    ).toEqual([]);
    expect(
      divergentFromBaseline(pinnedOff, frontendEnv, 'mainnet', 'frontend'),
    ).toEqual(['entity-claim-entry', 'sitemap']);
    expect(baselineValues(frontendEnv, 'mainnet', 'frontend')).toEqual({
      'agent-tools': false,
      'entity-claim-entry': true,
      sitemap: true,
    });
  });
});

describe('revision validation', () => {
  test('accepts a well-formed revision and copies its values', () => {
    const input = revision({ 'treasury-drep-turnout': false });
    const result = validateRuntimeRevision(input, 'preview');
    expect(result).toEqual({ ok: true, revision: input });
    if (result.ok) expect(result.revision.values).not.toBe(input.values);
  });

  test.each([
    ['unknown key', revision({ ['raw-env' as 'sitemap']: true })],
    ['non-boolean value', revision({ sitemap: 'true' as unknown as boolean })],
    ['setting outside its network', revision({ sitemap: true })],
    ['other environment', revision({}, { environment: 'mainnet' })],
    ['schema drift', { ...revision({}), schema: 2 }],
    ['extra field', { ...revision({}), secrets: {} }],
    ['zero revision', revision({}, { revision: 0, basedOn: 0 })],
    ['basedOn not earlier', revision({}, { revision: 3, basedOn: 3 })],
    ['missing reason', revision({}, { reason: '  ' })],
    [
      'local timestamp',
      revision({}, { publishedAt: '2026-12-17T23:00:00+03:00' }),
    ],
    ['array values', { ...revision({}), values: [] }],
  ])('rejects %s', (_label, input) => {
    expect(validateRuntimeRevision(input, 'preview').ok).toBe(false);
  });

  test('never throws and never accepts arbitrary input (seeded fuzz)', () => {
    let seed = 727;
    const next = () => (seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31);
    const atoms = [null, true, false, 0, 1, -1, 2.5, '', 'x', [], {}, 'true'];
    const value = (depth: number): unknown => {
      const pick = next() % (depth > 2 ? atoms.length : atoms.length + 2);
      if (pick === atoms.length) return [value(depth + 1)];
      if (pick === atoms.length + 1)
        return {
          [['revision', 'values', 'sitemap', 'reason'][next() % 4]]: value(
            depth + 1,
          ),
        };
      return atoms[pick];
    };
    for (let i = 0; i < 2_000; i += 1) {
      const candidate = {
        ...revision({}),
        [['revision', 'basedOn', 'values', 'reason', 'publishedAt'][i % 5]]:
          value(0),
      };
      const result = validateRuntimeRevision(candidate, 'preview');
      if (result.ok) {
        expect(Number.isSafeInteger(result.revision.revision)).toBe(true);
        for (const v of Object.values(result.revision.values))
          expect(typeof v).toBe('boolean');
      }
    }
  });
});

describe('public projection', () => {
  const published = revision(
    { 'treasury-drep-turnout': false, 'claim-mail': false },
    { environment: 'mainnet' },
  );

  test('carries only public overrides for the network', () => {
    expect(publicRuntimeOverrides(published, 'mainnet')).toEqual({
      'treasury-drep-turnout': false,
    });
    expect(publicRuntimeOverrides(null, 'mainnet')).toEqual({});
  });

  test('resolves against the frontend env exactly like the backend rule', () => {
    const frontendEnv = {
      ENTITY_CLAIMS_ENABLED: 'true',
      SITEMAP_ENABLED: 'true',
      TREASURY_DREP_TURNOUT_ENABLED: 'true',
    };
    const config = {
      schema: 1 as const,
      revision: 2,
      status: 'fresh' as const,
      overrides: publicRuntimeOverrides(published, 'mainnet'),
    };
    for (const id of publicRuntimeSettingIds)
      expect(
        resolvePublicRuntimeSetting(id, config, frontendEnv, 'mainnet'),
      ).toBe(
        resolveRuntimeSetting(
          setting(id),
          resolution({ revision: published }),
          frontendEnv,
          'mainnet',
        ),
      );
    expect(
      resolvePublicRuntimeSetting('sitemap', config, frontendEnv, 'preview'),
    ).toBe(false);
  });
});

describe('resolution', () => {
  const env = {
    TREASURY_DREP_TURNOUT_ENABLED: 'true',
    CLAIM_MAIL_ENABLED: 'true',
  };
  const turnout = setting('treasury-drep-turnout');
  const claimMail = setting('claim-mail');

  test('without a runtime source, deployment values are authoritative', () => {
    const r = resolution({ sourceConfigured: false, ageMs: null });
    expect(runtimeStatus(r)).toBe('env');
    expect(resolveRuntimeSetting(turnout, r, env, 'mainnet')).toBe(true);
    expect(resolveRuntimeSetting(claimMail, r, env, 'mainnet')).toBe(true);
  });

  test('explicit false overrides; unset inherits the baseline', () => {
    const off = resolution({
      revision: revision({ 'treasury-drep-turnout': false }),
    });
    const unset = resolution({ revision: revision({}) });
    expect(resolveRuntimeSetting(turnout, off, env, 'mainnet')).toBe(false);
    expect(resolveRuntimeSetting(turnout, unset, env, 'mainnet')).toBe(true);
    expect(resolveRuntimeSetting(turnout, unset, {}, 'mainnet')).toBe(false);
  });

  test('a pause setting can never enable what the deployment disabled', () => {
    const on = resolution({ revision: revision({ 'claim-mail': true }) });
    expect(resolveRuntimeSetting(claimMail, on, {}, 'mainnet')).toBe(false);
    expect(resolveRuntimeSetting(claimMail, on, env, 'mainnet')).toBe(true);
    const paused = resolution({ revision: revision({ 'claim-mail': false }) });
    expect(resolveRuntimeSetting(claimMail, paused, env, 'mainnet')).toBe(
      false,
    );
  });

  test('stale read-side settings keep the last known good revision', () => {
    const r = resolution({
      revision: revision({ 'treasury-drep-turnout': false }),
      ageMs: 3_600_000,
    });
    expect(runtimeStatus(r)).toBe('stale');
    expect(resolveRuntimeSetting(turnout, r, env, 'mainnet')).toBe(false);
  });

  test('outbound settings do not silently come back on when unconfirmed', () => {
    const active = revision({ 'claim-mail': true });
    const tooOld = resolution({ revision: active, ageMs: 600_001 });
    const unknown = resolution({ revision: null, ageMs: null });
    const neverConfirmed = resolution({ revision: active, ageMs: null });
    expect(resolveRuntimeSetting(claimMail, tooOld, env, 'mainnet')).toBe(
      false,
    );
    expect(resolveRuntimeSetting(claimMail, unknown, env, 'mainnet')).toBe(
      false,
    );
    expect(
      resolveRuntimeSetting(claimMail, neverConfirmed, env, 'mainnet'),
    ).toBe(false);
    expect(runtimeStatus(unknown)).toBe('degraded');
    expect(resolveRuntimeSetting(turnout, unknown, env, 'mainnet')).toBe(true);
  });

  test('an empty, confirmed store keeps deployment values', () => {
    const r = resolution({ neverPublished: true });
    expect(runtimeStatus(r)).toBe('fresh');
    expect(resolveRuntimeSetting(claimMail, r, env, 'mainnet')).toBe(true);
  });

  test('settings outside their network are always off', () => {
    const r = resolution({ revision: revision({}) });
    expect(
      resolveRuntimeSetting(
        setting('sitemap'),
        r,
        { SITEMAP_ENABLED: 'true' },
        'preview',
      ),
    ).toBe(false);
  });
});

test('Mainnet retains deployment baselines for both Preview-only runtime pilots', () => {
  for (const id of ['delegation-stake', 'action-turnout-source'] as const) {
    const setting = runtimeSetting(id);
    const env = {
      DELEGATION_STAKE_ENABLED: 'true',
      GATEWAY_ACTION_TURNOUT: 'true',
    };
    const snapshot = {
      revision: {
        schema: 1 as const,
        environment: 'mainnet' as const,
        revision: 1,
        basedOn: 0,
        publishedAt: '2026-12-17T20:00:00.000Z',
        reason: 'parity',
        values: { [id]: false },
      },
      neverPublished: false,
      ageMs: 0,
      staleAfterMs: 120000,
      failSafeAfterMs: 600000,
      sourceConfigured: true,
    };
    expect(resolveRuntimeSetting(setting, snapshot, env, 'mainnet')).toBe(true);
    expect(resolveRuntimeSetting(setting, snapshot, env, 'preview')).toBe(
      false,
    );
  }
});

test('Mainnet health does not report an inert Preview-only pilot value as divergent', () => {
  const env = {
    DELEGATION_STAKE_ENABLED: 'true',
    GATEWAY_ACTION_TURNOUT: 'true',
  };
  const values = {
    'delegation-stake': false,
    'action-turnout-source': false,
  };
  expect(
    divergentFromBaseline(
      revision(values, { environment: 'mainnet' }),
      env,
      'mainnet',
      'backend',
    ),
  ).toEqual([]);
  expect(
    divergentFromBaseline(revision(values), env, 'preview', 'backend'),
  ).toEqual(['delegation-stake', 'action-turnout-source']);
});
