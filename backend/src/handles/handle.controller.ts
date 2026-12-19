import {
  BadRequestException,
  Body,
  CanActivate,
  Controller,
  ExecutionContext,
  Get,
  Header,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
  Param,
  Post,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { bech32 } from 'bech32';
import type { Request } from 'express';
import { z } from 'zod';
import {
  disputeClient,
  disputeClientBucket,
} from '../entity-disputes/dispute-client';
import {
  DefaultHandleResolver,
  holderAddress,
} from './default-handle-resolver';
import { DrepHandleIndex } from './drep-handle-index';
import {
  buildDrepHandleMappings,
  canonicalDrepId,
} from './drep-handle-mappings';
import type { HandleBatch, ResolvedHandle } from './handle-api';
import { HandleBackfill } from './handle-backfill';
import { HandleCache } from './handle-cache';
import { HandleClient } from './handle-client';
import { handleNetworkId, handleRuntime } from './handle-contract';

const batch = z
  .object({ addresses: z.array(z.string().max(128)).min(1).max(100) })
  .strict();

// Per-process abuse limit, separate from the shared upstream queue. Never
// trust caller-supplied forwarding headers or retain an unbounded IP map.
@Injectable()
export class HandleRateGuard implements CanActivate {
  private readonly counts = new Map<string, number>();
  private resetAt = 0;
  constructor(@Inject(ConfigService) private readonly config: ConfigService) {}
  canActivate(context: ExecutionContext) {
    const now = Date.now();
    if (now >= this.resetAt) {
      this.counts.clear();
      this.resetAt = now + 60000;
    }
    const request = context.switchToHttp().getRequest<Request>();
    let ip: string;
    try {
      ip = disputeClientBucket(
        disputeClient(
          request,
          this.config.get<string>('ADA_HANDLE_TRUSTED_PROXIES'),
        ),
      );
    } catch {
      // The shared helper's message names entity disputes; keep it generic here.
      throw new ServiceUnavailableException();
    }
    const count = this.counts.get(ip) ?? 0;
    if (count >= 60 || (!count && this.counts.size >= 10000))
      throw new HttpException(
        'Too many handle requests',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    this.counts.set(ip, count + 1);
    return true;
  }
}

// Only called after canonical Shelley address and network validation.
function holderType(holder: string): ResolvedHandle['holderType'] {
  const header = bech32.fromWords(bech32.decode(holder, 128).words)[0] >> 4;
  // CIP-19: script payment or stake credential, including script rewards.
  if ([1, 2, 3, 7, 15].includes(header)) return 'script';
  return header === 6 ? 'enterprise' : 'wallet';
}

@Controller('handles')
@UseGuards(HandleRateGuard)
export class HandleController {
  private readonly runtime: ReturnType<typeof handleRuntime>;
  constructor(
    @Inject(ConfigService) config: ConfigService,
    @Inject(HandleCache) private readonly cache: HandleCache,
    @Inject(DefaultHandleResolver)
    private readonly resolver: DefaultHandleResolver,
    @Inject(DrepHandleIndex) private readonly index: DrepHandleIndex,
    @Inject(HandleClient) private readonly client: HandleClient,
    @Inject(HandleBackfill) private readonly backfill: HandleBackfill,
  ) {
    this.runtime = handleRuntime(config);
  }

  private networkId() {
    if (!this.runtime.enabled || !this.runtime.network)
      throw new ServiceUnavailableException();
    return handleNetworkId(this.runtime.network);
  }

  @Post('lookup')
  @HttpCode(200)
  async lookup(@Body() body: unknown): Promise<HandleBatch> {
    const parsed = batch.safeParse(body);
    if (!parsed.success) throw new BadRequestException();
    const network = this.networkId();
    const groups = new Map<string, string[]>();
    for (const input of new Set(parsed.data.addresses)) {
      const key =
        holderAddress(input, network) ??
        (canonicalDrepId(input) === input ? input : undefined);
      if (!key)
        throw new BadRequestException('Invalid identifier for this network');
      const aliases = groups.get(key) ?? [];
      aliases.push(input);
      groups.set(key, aliases);
    }
    const results: HandleBatch['results'] = {};
    const pending = new Set(parsed.data.addresses);
    const jobs = Array.from(groups, async ([key, aliases]) => {
      const load = () =>
        key.startsWith('drep1')
          ? this.index.lookup(key)
          : this.resolver.resolve(key);
      const answer = await this.cache.lookup(key, load);
      if (answer.kind === 'unavailable') {
        if (answer.reason === 'busy') this.backfill.schedule(key, load);
        return;
      }
      for (const alias of aliases) {
        results[alias] =
          answer.kind === 'not_found'
            ? null
            : {
                handle: answer.value.handle,
                kind: answer.value.kind,
                checkedAt: new Date(answer.checkedAt).toISOString(),
              };
        pending.delete(alias);
      }
    });
    // Leave late fills running for the one client retry, but freeze this reply.
    let timer: NodeJS.Timeout;
    const deadline = new Promise<void>((done) => {
      timer = setTimeout(done, 1500);
    });
    try {
      await Promise.race([Promise.allSettled(jobs), deadline]);
    } finally {
      clearTimeout(timer);
    }
    return { results: { ...results }, pending: [...pending] };
  }

  @Get('resolve/:name')
  @Header('Cache-Control', 'no-store')
  async resolve(@Param('name') input: string): Promise<ResolvedHandle> {
    const name = input.replace(/^\$/, '');
    if (
      name.length > 28 ||
      !/^(?:[a-z0-9_.-]{1,15}|[a-z0-9_.-]+@[a-z0-9_.-]{1,15})$/i.test(name) ||
      name === '.' ||
      name === '..'
    )
      throw new BadRequestException();
    const network = this.networkId();
    const result = await this.client.getHandle(name.toLowerCase());
    if (result.kind === 'not_found') throw new NotFoundException();
    if (result.kind === 'unavailable') throw new ServiceUnavailableException();
    const row = result.value;
    if (
      !holderAddress(row.holder, network) ||
      row.handle_type === 'virtual_subhandle'
    )
      throw new ServiceUnavailableException();
    const drepId =
      row.handle_type === 'nft_subhandle'
        ? Object.keys(buildDrepHandleMappings([row]))[0]
        : undefined;
    return {
      handle: row.name,
      kind: drepId ? 'drep' : row.handle_type,
      holder: row.holder,
      holderType: holderType(row.holder),
      ...(drepId ? { drepId } : {}),
      checkedAt: new Date().toISOString(),
    };
  }
}
