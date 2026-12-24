import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import {
  constitutionMarkdown,
  parseConstitutionText,
} from './constitution-text';
import type {
  ConstitutionAnchor,
  ConstitutionText,
  ConstitutionTextCheck,
} from './constitution.types';

export interface ConstitutionTextResult {
  textCheck: ConstitutionTextCheck;
  textSource: string | null;
  text: ConstitutionText | null;
}

interface StoredText {
  text_check: ConstitutionTextCheck | null;
  /** Exact text, so it can be compared with what is kept in memory. */
  fetched_at: string | null;
  /** Only selected when the kept bytes changed since they were parsed. */
  body: Buffer | null;
  source_host: string | null;
}

interface KeptText {
  fetchedAt: string;
  result: ConstitutionTextResult;
}

const unavailable: ConstitutionTextResult = {
  textCheck: 'unreachable',
  textSource: null,
  text: null,
};
const MAX_KEPT = 50;

/**
 * Reads the constitution texts the queue keeps (#814): it fetches each one from
 * its anchor, checks it against the anchor hash and retries failures with
 * backoff. A mismatch keeps its bytes, so it can still be shown.
 */
@Injectable()
export class ConstitutionTexts {
  /**
   * Kept texts, each parsed once per fetch. A match never changes, so it is served
   * without a query; a mismatch is parsed again only when its bytes change.
   */
  private readonly kept = new Map<string, KeptText>();
  /** One read per anchor at a time, so concurrent readers share one parse. */
  private readonly reading = new Map<string, Promise<ConstitutionTextResult>>();
  constructor(@InjectDataSource('default') private readonly db: DataSource) {}

  read(anchor: ConstitutionAnchor | null): Promise<ConstitutionTextResult> {
    if (!anchor) return Promise.resolve(unavailable);
    const kept = this.kept.get(anchor.hash);
    if (kept?.result.textCheck === 'match') return Promise.resolve(kept.result);
    const pending = this.reading.get(anchor.hash);
    if (pending !== undefined) return pending;
    const reading = this.load(anchor.hash, kept).finally(() =>
      this.reading.delete(anchor.hash),
    );
    this.reading.set(anchor.hash, reading);
    return reading;
  }

  private async load(
    hash: string,
    kept: KeptText | undefined,
  ): Promise<ConstitutionTextResult> {
    const [row] = await this.db.query<StoredText[]>(
      `SELECT text_check, source_host, fetched_at::text AS fetched_at,
         CASE WHEN fetched_at::text IS DISTINCT FROM $2 THEN body END AS body
       FROM constitution_texts WHERE anchor_hash = $1`,
      [hash, kept?.fetchedAt ?? null],
    );
    if (
      !row?.fetched_at ||
      (row.text_check !== 'match' && row.text_check !== 'mismatch')
    )
      return unavailable;
    // The bytes are rewritten, and fetched_at moved, whenever the check changes.
    if (kept?.fetchedAt === row.fetched_at) return kept.result;
    if (!row.body) return unavailable;
    const markdown = constitutionMarkdown(row.body);
    const result: ConstitutionTextResult = {
      textCheck: row.text_check,
      textSource: row.source_host,
      text: markdown === null ? null : parseConstitutionText(markdown),
    };
    this.kept.delete(hash);
    if (this.kept.size >= MAX_KEPT) {
      const [oldest] = this.kept.keys();
      this.kept.delete(oldest);
    }
    this.kept.set(hash, { fetchedAt: row.fetched_at, result });
    return result;
  }
}
