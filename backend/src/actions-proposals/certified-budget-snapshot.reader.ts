import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

type Certification = {
  snapshot: string;
  at: string;
  version: number;
  fingerprint: string;
  powers: 'captured' | 'powers_missing' | 'historical';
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
    const { snapshot, at, version, fingerprint, powers } = row.certification;
    return {
      source: 'ekklesia' as const,
      id: snapshot,
      capturedAt: row.frozen_at.toISOString(),
      certifiedAt: at,
      certifiedVersion: version,
      fingerprint,
      powers,
    };
  }
}
