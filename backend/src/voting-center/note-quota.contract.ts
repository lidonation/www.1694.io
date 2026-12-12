import type { DataSource, EntityManager } from 'typeorm';

export const NOTE_QUOTA_WINDOW_MS = 24 * 60 * 60 * 1000;
export const NOTE_ACTION_LIMIT = 3;
export const NOTE_DAY_LIMIT = 20;
export const REPORT_DAY_LIMIT = 10;

export type VotingCenterQuotaRequest =
  | {
      kind: 'note';
      /** Canonical hash of the proven stake credential, not an account or wallet ID. */
      actor: string;
      /** One canonical governance action reference per note. Omit answers without notes. */
      actions: readonly string[];
    }
  | { kind: 'report'; actor: string };

export interface VotingCenterQuotaRefusal {
  code: 'NOTE_LIMIT_ACTION' | 'NOTE_LIMIT_DAY' | 'REPORT_LIMIT_DAY';
  retryAt: string;
}

/** A short database write; its quota events commit or roll back with it. */
export type WithVotingCenterQuota = <T>(
  db: Pick<DataSource, 'transaction'>,
  request: VotingCenterQuotaRequest,
  write: (manager: EntityManager) => Promise<T>,
) => Promise<T>;
