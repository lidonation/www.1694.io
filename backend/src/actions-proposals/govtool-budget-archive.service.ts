import { HttpService } from '@nestjs/axios';
import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { firstValueFrom } from 'rxjs';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import type {
  BudgetEligibility,
  BudgetTally,
} from './budget-interaction.contract';

type ArchiveSource = { network: 'mainnet'; readOnly: true; url: string };
type ArchivedTally = BudgetTally & { archive: ArchiveSource };

const archiveBase = 'https://preview.gov.tools/budget-proposals-2025';
const proposalId = /^[1-9]\d{0,14}$/;
const id = z.union([z.number().int().positive(), z.string().regex(proposalId)]);
const count = z.number().int().nonnegative();
const archiveSchema = z.object({
  master_id: z.string().regex(proposalId),
  versions: z
    .array(
      z.object({
        id,
        attributes: z.looseObject({
          master_id: z.string(),
          is_active: z.boolean(),
        }),
      }),
    )
    .min(1),
  comments: z.array(
    z.object({ id, attributes: z.looseObject({ comment_text: z.string() }) }),
  ),
  polls: z.array(
    z.object({
      id,
      attributes: z.looseObject({
        bd_proposal_id: id,
        poll_yes: count,
        poll_no: count,
        is_poll_active: z.boolean(),
        createdAt: z.iso.datetime({ offset: true }),
      }),
    }),
  ),
});

@Injectable()
export class GovtoolBudgetArchiveService {
  constructor(
    private readonly config: ConfigService,
    private readonly http: HttpService,
    @InjectDataSource() private readonly db: DataSource,
  ) {}

  async applies(id: string): Promise<boolean> {
    if (
      !proposalId.test(id) ||
      this.config.get('CARDANO_NETWORK') !== 'preview' ||
      this.config.get('GOVTOOL_BUDGET_ARCHIVE_ENABLED') !== 'true'
    )
      return false;
    const matches = await this.db.query<Array<{ historical: boolean }>>(
      `SELECT c.group_slug = 'intersect' AND c.slug = '2025-cardano-budget'
          AND c.end_date < CURRENT_DATE AS historical
       FROM funding_cycles c
       WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(COALESCE(c.record->'proposalList'->'rows','[]'::jsonb)) r
          WHERE r->>'id'=$1 OR COALESCE(r->'detail'->'legacyIds','[]'::jsonb) ? $1
             OR r->'poll'->>'proposalId'=$1)`,
      [id],
    );
    return matches.every(({ historical }) => historical);
  }

  async read(id: string) {
    if (!proposalId.test(id))
      throw new NotFoundException('Archived proposal not found.');
    const url = `${archiveBase}/${id}.json`;
    let body: unknown;
    try {
      ({ data: body } = await firstValueFrom(
        this.http.get<unknown>(url, {
          maxRedirects: 0,
          timeout: 3500,
          maxContentLength: 2 * 1024 * 1024,
          headers: { Accept: 'application/json' },
          upstream: 'govtool-budget-archive',
        }),
      ));
    } catch (error) {
      if (
        (error as { response?: { status?: number } } | null)?.response
          ?.status === 404
      )
        throw new NotFoundException('Archived proposal not found.');
      throw new ServiceUnavailableException(
        'The GovTool budget archive is unavailable.',
      );
    }
    const archive = archiveSchema.safeParse(body);
    if (
      !archive.success ||
      archive.data.master_id !== id ||
      archive.data.versions.some(
        ({ attributes }) => attributes.master_id !== id,
      )
    )
      throw new ServiceUnavailableException(
        'The GovTool budget archive returned an invalid proposal.',
      );
    const { versions, comments, polls } = archive.data;
    const document =
      versions.find((version) => String(version.id) === id) ??
      versions.find((version) => version.attributes.is_active) ??
      versions[0];
    // GovTool's archive chooses the newest formerly active poll, or the newest poll when none was active.
    const poll = polls
      .filter(({ attributes }) => String(attributes.bd_proposal_id) === id)
      .sort(
        (a, b) =>
          Number(b.attributes.is_poll_active) -
            Number(a.attributes.is_poll_active) ||
          Date.parse(b.attributes.createdAt) -
            Date.parse(a.attributes.createdAt),
      )[0];
    return {
      document,
      comments,
      poll: poll
        ? { ...poll, attributes: { ...poll.attributes, is_poll_active: false } }
        : null,
      source: {
        network: 'mainnet' as const,
        readOnly: true as const,
        url,
        counts: poll
          ? { yes: poll.attributes.poll_yes, no: poll.attributes.poll_no }
          : null,
      },
    };
  }

  async tally(id: string): Promise<ArchivedTally> {
    const record = await this.read(id);
    if (!record.poll || !record.source.counts)
      throw new NotFoundException('Archived poll not found.');
    const side = (count: number) => ({
      count,
      unknownPowerCount: count,
      powerAda: null,
      sharePercent: null,
    });
    return {
      proposalId: id,
      pollId: String(record.poll.id),
      state: 'final',
      snapshot: null,
      totalPowerAda: null,
      responders: [],
      shareBasis: 'known_power',
      yes: side(record.source.counts.yes),
      no: side(record.source.counts.no),
      archive: record.source,
    };
  }

  async guardWrite(id: string): Promise<void> {
    if (await this.applies(id))
      throw new ForbiddenException(
        'The 2025 GovTool budget archive is read-only.',
      );
  }
}

export const archiveEligibility: BudgetEligibility = {
  canComment: false,
  canRespond: false,
  canChange: false,
  canWithdraw: false,
  reason: 'poll_closed',
  drepId: null,
  votingPowerAda: null,
  response: null,
};
