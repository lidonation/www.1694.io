import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

type Powers = 'captured' | 'powers_missing' | 'historical';
type Certification =
  | {
      basis?: 'certified';
      snapshot: string;
      at: string;
      version: number;
      fingerprint: string;
      powers: Powers;
    }
  | {
      basis: 'legacy-final';
      source: 'final';
      resultsUpdatedAt: string | null;
      fingerprint: string;
      powers: Powers;
    };

@Injectable()
export class CertifiedBudgetSnapshotReader {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  async readCycle(group: string, cycle: string) {
    const [row] = await this.db.query<
      { certification: Certification; frozen_at: Date }[]
    >(
      `SELECT certification, frozen_at FROM budget_upstream_source
       WHERE group_slug=$1 AND cycle_slug=$2 AND frozen_at IS NOT NULL AND certification IS NOT NULL`,
      [group, cycle],
    );
    if (!row) return null;
    const { certification } = row;
    const common = {
      source: 'ekklesia' as const,
      capturedAt: row.frozen_at.toISOString(),
      fingerprint: certification.fingerprint,
      powers: certification.powers,
    };
    // Ekklesia published final results for this legacy ballot but never certified them.
    if (certification.basis === 'legacy-final')
      return {
        ...common,
        basis: 'legacy-final' as const,
        resultsUpdatedAt: certification.resultsUpdatedAt,
      };
    return {
      ...common,
      basis: 'certified' as const,
      id: certification.snapshot,
      certifiedAt: certification.at,
      certifiedVersion: certification.version,
    };
  }
}
