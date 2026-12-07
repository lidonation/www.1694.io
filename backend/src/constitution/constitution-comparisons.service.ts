import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager } from 'typeorm';
import { COMPARER_VERSION } from './constitution-comparison';
import type { ConstitutionComparison } from './constitution-comparison.types';

@Injectable()
export class ConstitutionComparisons {
  constructor(@InjectDataSource('default') private readonly db: DataSource) {}

  async keep(
    fromHash: string,
    toHash: string,
    compute: () => ConstitutionComparison,
  ): Promise<ConstitutionComparison> {
    const key = [fromHash, toHash, COMPARER_VERSION];
    const read = async (client: DataSource | EntityManager) => {
      const [row] = await client.query<{ result: ConstitutionComparison }[]>(
        `SELECT result FROM constitution_comparisons
         WHERE from_hash = $1 AND to_hash = $2 AND comparer_version = $3`,
        key,
      );
      return row?.result;
    };
    const kept = await read(this.db);
    if (kept) return kept;
    return this.db.transaction('READ COMMITTED', async (tx) => {
      // Across replicas, only the request holding this ordered pair's lock
      // computes it. Under READ COMMITTED the second read sees the winner.
      await tx.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, [
        `constitution-comparison:${key.join(':')}`,
      ]);
      const existing = await read(tx);
      if (existing) return existing;
      const result = compute();
      await tx.query(
        `INSERT INTO constitution_comparisons (from_hash, to_hash, comparer_version, result)
         VALUES ($1, $2, $3, $4::jsonb)`,
        [...key, JSON.stringify(result)],
      );
      return result;
    });
  }
}
