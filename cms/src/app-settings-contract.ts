import { runtimeSettings, type RuntimeSettingId, type RuntimeSettingValues } from './runtime-settings.contract';

export type SettingsChange = {
  id: RuntimeSettingId;
  before: boolean | null;
  after: boolean | null;
};

export function settingsDiff(before: RuntimeSettingValues, after: RuntimeSettingValues): SettingsChange[] {
  return runtimeSettings.flatMap(({ id }) => before[id] === after[id] ? [] : [{
    id, before: before[id] ?? null, after: after[id] ?? null,
  }]);
}

export const highRisk = (changes: SettingsChange[]) => changes.some(({ id }) =>
  id === 'entity-claim-entry' || runtimeSettings.some((setting) => setting.id === id && setting.kind === 'pause'));

export type ChangeKind = 'edit' | 'restore' | 'promote';
export type RevisionAudit = {
  proposal: number;
  kind: ChangeKind;
  proposedBy: string;
  proposedAt: string;
  highRisk: boolean;
  sourceRevision: number | null;
  diff: SettingsChange[];
};

export type SettingsProposal = Omit<RevisionAudit, 'proposal' | 'proposedAt'> & {
  id: number;
  basedOn: number;
  reason: string;
  createdAt: string;
};

export type SettingsRevision = {
  id: number;
  revision?: number | null;
  environment?: string | null;
  createdAt: string;
  reason: string;
  publishedBy?: string | null;
  audit?: RevisionAudit | null;
};

export type SettingsState = {
  environment: 'preview' | 'mainnet';
  head: number;
  values: RuntimeSettingValues;
  history: SettingsRevision[];
  pending: SettingsProposal[];
  propagation: { status: 'env' | 'fresh' | 'stale' | 'degraded'; revision: number | null; ageSeconds: number | null; effective: RuntimeSettingValues } | null;
  actor: string;
  promotionEnabled: boolean;
};
