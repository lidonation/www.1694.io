import { upstreamFetch } from '../common/http/shared/http-client';
import type { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import {
  ballotSchema,
  ekklesiaProposalSchema,
  voterSchema,
  voterSummarySchema,
} from './upstream.schemas';
import {
  collectPages,
  EKKLESIA_URL,
  type EkklesiaPacing,
  MODULE_URL,
  PAGE_LIMIT,
  routeKey,
  upstreamBase,
  type UpstreamCache,
  UpstreamHttp,
} from './upstream-http';

export class EkklesiaClient {
  private readonly http: UpstreamHttp;
  private readonly proposal: ReturnType<typeof ekklesiaProposalSchema>;

  constructor(
    config: ConfigService,
    pacing: EkklesiaPacing,
    fetch: typeof globalThis.fetch = upstreamFetch('ekklesia'),
  ) {
    this.http = new UpstreamHttp(
      upstreamBase(config, 'EKKLESIA_API_URL', EKKLESIA_URL),
      'ekklesia',
      fetch,
      pacing,
    );
    this.proposal = ekklesiaProposalSchema(
      upstreamBase(config, 'INTERSECT_PROPOSAL_MODULE_URL', MODULE_URL),
    );
  }

  listBallots(cache?: UpstreamCache) {
    return this.pages('ballots', ballotSchema, (row) => row._id, cache);
  }

  getBallot(id: string, cache?: UpstreamCache) {
    const key = routeKey(id, 'ballot ID');
    return this.http.read(
      `ballots/${key}`,
      ballotSchema.refine((row) => row._id === key, 'Unexpected ballot ID'),
      cache,
    );
  }

  listBallotProposals(id: string, cache?: UpstreamCache) {
    const key = routeKey(id, 'ballot ID');
    return this.pages(
      `ballots/${key}/proposals`,
      this.proposal.refine(
        (row) => row.ballotId === key,
        'Unexpected proposal ballot ID',
      ),
      (row) => row._id,
      cache,
    );
  }

  getProposal(id: string, cache?: UpstreamCache) {
    const key = routeKey(id, 'proposal ID');
    return this.http.read(
      `proposals/${key}`,
      this.proposal.refine((row) => row._id === key, 'Unexpected proposal ID'),
      cache,
    );
  }

  listVoters(cache?: UpstreamCache) {
    return this.pages('voters', voterSummarySchema, (row) => row.userId, cache);
  }

  getVoter(drepId: string, cache?: UpstreamCache) {
    const key = routeKey(drepId, 'DRep ID');
    return this.http.read(`voters/${key}`, voterSchema, cache);
  }

  private pages<T>(
    route: string,
    item: z.ZodType<T>,
    key: (row: T) => string,
    cache?: UpstreamCache,
  ) {
    const schema = z
      .object({
        data: z.array(item).max(PAGE_LIMIT),
        pagination: z.object({
          page: z.int().positive(),
          limit: z.int().positive().max(PAGE_LIMIT),
          total: z.int().nonnegative(),
          totalPages: z.int().nonnegative(),
        }),
      })
      .refine(
        ({ data, pagination }) =>
          data.length <= pagination.limit &&
          (pagination.total === 0 || pagination.page <= pagination.totalPages),
        'Invalid Ekklesia page boundaries',
      );
    return collectPages(async (page) => {
      const result = await this.http.read(
        `${route}?page=${page}&limit=${PAGE_LIMIT}`,
        schema,
        cache,
      );
      const { data, pagination } = result.data;
      return {
        ...result,
        data: {
          data,
          page: pagination.page,
          next: pagination.page < pagination.totalPages,
          total: pagination.total,
        },
      };
    }, key);
  }
}
