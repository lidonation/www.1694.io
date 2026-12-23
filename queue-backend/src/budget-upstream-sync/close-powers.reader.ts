import { outboundFetch } from '../common/http/shared/http-client';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import { hasGatewayProvenance } from '../action-surveys/shared/gateway-provenance';
import { RequestBudget } from '../blockfrost/request-budget';
import { inBatch } from '../blockfrost/sync-run';

@Injectable()
export class ClosePowersReader {
  constructor(
    private readonly config: ConfigService,
    private readonly budget: RequestBudget,
  ) {}

  async read() {
    const base = new URL(this.config.getOrThrow<string>('CARDANO_API_URL'));
    if (
      !['http:', 'https:'].includes(base.protocol) ||
      base.username ||
      base.password
    )
      throw new Error('Invalid gateway base');
    const projectId = this.config.getOrThrow<string>('CARDANO_API_PROJECT_ID');
    const network = this.config.get<string>('CARDANO_NETWORK');
    const signal = AbortSignal.timeout(30_000);
    // Honour the CARDANO_DAILY_LIMIT kill switches like every other gateway read.
    const budget = this.budget;
    const scope = budget.scope();
    async function read(route: string, cursor?: string) {
      await budget.acquire(scope, inBatch());
      const url = new URL(`/api/v2/governance/${route}`, base);
      if (route !== 'tip') url.searchParams.set('limit', '100');
      if (cursor) url.searchParams.set('after', cursor);
      const response = await outboundFetch(url, {
        upstream: 'gateway',
        signal,
        redirect: 'error',
        headers: { project_id: projectId },
      });
      if (!response.ok) throw new Error('Gateway distribution read failed');
      const body: unknown = await response.json();
      if (
        !hasGatewayProvenance(body, network, true) ||
        body.freshness !== 'current'
      )
        throw new Error('Gateway distribution is not current and verified');
      return body;
    }
    const tip = await read('tip');
    const epoch = Number(tip.epoch) - 1;
    if (epoch < 0) throw new Error('No completed epoch');
    const cursors = new Set<string>();
    const powers = new Map<string, string>();
    let next: string | null = null;
    do {
      const page = await read(`drep-distribution/${epoch}/dreps`, next);
      const cursor = page.next_cursor;
      if (
        !Array.isArray(page.data) ||
        (cursor !== null &&
          (typeof cursor !== 'string' ||
            !/^[A-Za-z0-9._~-]{1,1024}$/.test(cursor) ||
            cursors.has(cursor)))
      )
        throw new Error('Invalid gateway distribution page');
      const rows = z
        .array(
          z.object({ drep_id: z.string(), amount: z.string().regex(/^\d+$/) }),
        )
        .parse(page.data);
      for (const { drep_id: id, amount } of rows) {
        if (!id.startsWith('drep1')) continue;
        if (powers.has(id))
          throw new Error('Duplicate DRep in gateway distribution');
        const lovelace = BigInt(amount);
        powers.set(
          id,
          `${lovelace / 1_000_000n}.${String(lovelace % 1_000_000n).padStart(6, '0')}`,
        );
      }
      next = cursor as string | null;
      if (next) cursors.add(next);
    } while (next);
    if (!powers.size)
      throw new Error('Gateway distribution did not include any DRep powers');
    return {
      epoch,
      powers: [...powers.keys()]
        .sort()
        .map((drepId) => ({ drepId, powerAda: powers.get(drepId) })),
    };
  }
}
