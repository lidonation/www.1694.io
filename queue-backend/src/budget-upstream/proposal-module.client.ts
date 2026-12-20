import { upstreamFetch } from '../common/http/shared/http-client';
import type { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import { moduleProposalSchema, voteSchema } from './upstream.schemas';
import {
  collectPages,
  MODULE_URL,
  PAGE_LIMIT,
  routeKey,
  upstreamBase,
  type UpstreamCache,
  UpstreamHttp,
} from './upstream-http';

export class ProposalModuleClient {
  private readonly http: UpstreamHttp;

  constructor(
    config: ConfigService,
    fetch: typeof globalThis.fetch = upstreamFetch('intersect-proposal-module'),
  ) {
    this.http = new UpstreamHttp(
      upstreamBase(config, 'INTERSECT_PROPOSAL_MODULE_URL', MODULE_URL),
      'intersect-proposal-module',
      fetch,
    );
  }

  getVote(slug: string, cache?: UpstreamCache) {
    const key = routeKey(slug, 'vote slug');
    return this.http.read(
      `votes/${key}`,
      voteSchema.refine((row) => row.slug === key, 'Unexpected vote slug'),
      cache,
    );
  }

  async listProposals(voteId: string, cache?: UpstreamCache) {
    const vote = routeKey(voteId, 'vote ID');
    const schema = z.object({
      data: z
        .array(
          moduleProposalSchema.refine(
            (row) => row.voteId === vote,
            'Unexpected proposal vote ID',
          ),
        )
        .max(PAGE_LIMIT),
      meta: z.object({
        page: z.int().positive(),
        hasNextPage: z.boolean(),
        total: z.int().nonnegative().optional(),
      }),
    });
    return collectPages(
      async (page) => {
        const result = await this.http.read(
          `proposals?vote=${vote}&page=${page}&limit=${PAGE_LIMIT}`,
          schema,
          cache,
        );
        const { data, meta } = result.data;
        return {
          ...result,
          data: {
            data,
            page: meta.page,
            next: meta.hasNextPage,
            total: meta.total,
          },
        };
      },
      (row) => row._id,
    );
  }

  getProposal(id: string, cache?: UpstreamCache) {
    const key = routeKey(id, 'proposal ID');
    return this.http.read(
      `proposals/${key}`,
      moduleProposalSchema.refine(
        (row) => row._id === key,
        'Unexpected proposal ID',
      ),
      cache,
    );
  }
}
