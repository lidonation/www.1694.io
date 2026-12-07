import {
  BudgetCommentUploads,
  verifyBudgetComment,
} from '../attachment/budget-comment-uploads';
import { GuardedUploadsService } from '../attachment/guarded-uploads.service';
import type { VerifiedBudgetComment } from '../attachment/budget-upload.contract';
import { UPLOAD_DEFAULT_API_ORIGIN } from '../attachment/upload-contract';
import { pollDrepName, pollResponseMetadata } from './poll-response-metadata';
import { BUDGET_POLL_REGISTRY } from './budget-registry.contract';
import type {
  BudgetPollRegistry,
  RegistryPoll,
} from './budget-registry.contract';
import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Optional,
  HttpException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { firstValueFrom } from 'rxjs';
import { budgetDrepKey as identityKey } from './budget-identity';
import { Drep } from '../entities/governance/drep.entity';
import { formatLovelaceAsAda } from '../governance/drep-stake.util';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import type { Signature } from '../entities/signatures.entity';
import {
  BUDGET_SESSION_CONTEXT,
  BUDGET_CYCLE_CONTEXT,
  BUDGET_SNAPSHOT_READER,
} from './budget-interaction.contract';
import type {
  BudgetSessionContext,
  BudgetCycleContext,
  BudgetSnapshotReader,
  BudgetEligibility,
  BudgetTally,
} from './budget-interaction.contract';
import type {
  BudgetCommentInput,
  BudgetVoteInput,
  BudgetChangeInput,
} from './budget-interaction.schemas';
import {
  budgetUpstreamFailure,
  BudgetUpstreamRefusal,
  readBudgetPage,
  readBudgetRecord,
} from './budget-upstream';
import type { BudgetRecord } from './budget-upstream';

const identifier = (v: unknown) =>
  typeof v === 'string' || (typeof v === 'number' && Number.isSafeInteger(v))
    ? String(v)
    : null;
const sameDrep = (a: string | null, b: string | null) =>
  a === null ? b === null : b !== null && identityKey(a) === identityKey(b);
const decimal = (v: unknown) =>
  typeof v === 'string' && /^\d+(\.\d{1,6})?$/.test(v) ? v : null;
const microAda = (v: string) => {
  const [a, b = ''] = v.split('.');
  return BigInt(a) * 1000000n + BigInt(b.padEnd(6, '0'));
};
type ResolvedSession = Awaited<ReturnType<BudgetSessionContext['resolve']>>;
type GovToolSession = NonNullable<ResolvedSession['govTool']>;
/** A GovTool token that is present and unexpired; otherwise sign-in is needed. */
const usableGovTool = (
  g: GovToolSession | null | undefined,
): g is GovToolSession =>
  !!g?.accessToken &&
  Number.isFinite(g.expiresAt.getTime()) &&
  g.expiresAt.getTime() > Date.now();

/** A stored final is served only when it names this proposal (and poll) and a snapshot. */
function finalTally(
  final: BudgetTally,
  proposalId: string,
  pollId?: string,
): BudgetTally {
  if (
    final.state !== 'final' ||
    final.proposalId !== proposalId ||
    !final.pollId ||
    (pollId !== undefined && final.pollId !== pollId) ||
    !final.snapshot
  )
    throw new ServiceUnavailableException('The final result is unavailable.');
  return final;
}

@Injectable()
export class BudgetInteractionService {
  private readonly base: string;
  private readonly apiOrigin: string;
  private readonly network: string | null;
  constructor(
    private readonly db: DataSource,
    private readonly http: HttpService,
    config: ConfigService,
    @Optional()
    @Inject(BUDGET_SESSION_CONTEXT)
    private readonly sessions?: BudgetSessionContext,
    @Optional()
    @Inject(BUDGET_CYCLE_CONTEXT)
    private readonly cycles?: BudgetCycleContext,
    @Optional()
    @Inject(BUDGET_SNAPSHOT_READER)
    private readonly snapshots?: BudgetSnapshotReader,
    @Optional()
    @Inject(BUDGET_POLL_REGISTRY)
    private readonly registry?: BudgetPollRegistry,
    @Optional() private readonly commentUploads?: BudgetCommentUploads,
    @Optional() private readonly uploads?: GuardedUploadsService,
    @Optional()
    private readonly chain?: BlockfrostService,
  ) {
    this.base = config.get<string>('PDF_BASE_URL') ?? '';
    this.apiOrigin =
      config.get<string>('PUBLIC_API_ORIGIN') ?? UPLOAD_DEFAULT_API_ORIGIN;
    this.network = config.get<string>('CARDANO_NETWORK') ?? null;
  }
  private configuredBase() {
    if (!this.base)
      throw new ServiceUnavailableException(
        'The proposal service is not configured.',
      );
    return this.base;
  }
  private url(path: string) {
    return `${this.configuredBase()}${path}`;
  }
  private async get(path: string, params: Record<string, unknown>) {
    try {
      return (
        await firstValueFrom(
          this.http.get<unknown>(this.url(path), { params, timeout: 15000 }),
        )
      ).data;
    } catch (e) {
      if (e instanceof ServiceUnavailableException) throw e;
      budgetUpstreamFailure(e);
    }
  }
  private async send(
    method: 'post' | 'put' | 'delete',
    path: string,
    body: unknown,
    token: string,
  ) {
    try {
      const headers = { Authorization: `Bearer ${token}` };
      if (method === 'delete')
        return (
          await firstValueFrom(
            this.http.delete<unknown>(this.url(path), {
              headers,
              timeout: 15000,
            }),
          )
        ).data;
      return (
        await firstValueFrom(
          this.http[method]<unknown>(this.url(path), body, {
            headers,
            timeout: 15000,
          }),
        )
      ).data;
    } catch (e) {
      if (e instanceof ServiceUnavailableException) throw e;
      budgetUpstreamFailure(e);
    }
  }
  private async principal(session: Signature, resolved?: ResolvedSession) {
    const p = resolved ?? (await this.sessions?.resolve(session));
    const g = p?.govTool;
    if (!p || !usableGovTool(g))
      throw new ForbiddenException('Sign in to GovTool to continue.');
    if (g.stakeKey !== session.stakeKey || !sameDrep(p.ownedDrepId, g.drepId))
      throw new ForbiddenException(
        'The GovTool sign-in does not match this session.',
      );
    return { ...p, govTool: g };
  }
  private async open(proposalId: string) {
    if (!this.cycles)
      throw new ServiceUnavailableException('The cycle status is unavailable.');
    if (!(await this.cycles.isOpen(proposalId)))
      throw new ForbiddenException('This cycle is closed.');
  }
  private async poll(proposalId: string, pollId?: string) {
    const p = readBudgetPage(
      await this.get('/bd-polls', {
        'filters[bd_proposal_id][$eq]': proposalId,
        ...(pollId ? { 'filters[id][$eq]': pollId } : {}),
        'pagination[page]': 1,
        'pagination[pageSize]': 1,
        'sort[0]': 'createdAt:desc',
      }),
    ).data[0];
    if (
      !p ||
      identifier(p.attributes.bd_proposal_id) !== proposalId ||
      (pollId && p.id !== pollId)
    )
      throw new BadRequestException(
        'This poll does not belong to this proposal.',
      );
    return p;
  }
  private async responses(pollId: string) {
    const result: BudgetRecord[] = [];
    const seen = new Set<string>();
    let total: number | undefined;
    for (let page = 1; ; page++) {
      const p = readBudgetPage(
        await this.get('/bd-poll-votes', {
          'filters[bd_poll_id][$eq]': pollId,
          'pagination[page]': page,
          'pagination[pageSize]': 100,
          'sort[0]': 'id:asc',
        }),
      );
      if (
        p.meta.pagination.page !== page ||
        (total !== undefined && total !== p.meta.pagination.total)
      )
        throw new ServiceUnavailableException(
          'Poll responses changed while reading. Try again.',
        );
      total = p.meta.pagination.total;
      for (const row of p.data) {
        if (
          seen.has(row.id) ||
          identifier(row.attributes.bd_poll_id) !== pollId ||
          typeof row.attributes.vote_result !== 'boolean' ||
          typeof row.attributes.drep_id !== 'string'
        )
          throw new BadGatewayException(
            'The proposal service returned inconsistent poll responses.',
          );
        seen.add(row.id);
        result.push(row);
      }
      if (page >= p.meta.pagination.pageCount) {
        if (seen.size !== total)
          throw new BadGatewayException(
            'The proposal service returned an incomplete poll.',
          );
        return result;
      }
      if (!p.data.length)
        throw new BadGatewayException(
          'The proposal service returned an incomplete page.',
        );
    }
  }
  /** Live DRep voting power from the Cardano gateway; an unregistered DRep has none. */
  private async power(drepId: string | null) {
    if (!drepId) return null;
    if (!this.chain)
      throw new ServiceUnavailableException(
        'DRep voting power needs the Cardano gateway.',
      );
    try {
      const { amount } = (await this.chain.getDRepInfo(drepId)) as {
        amount?: unknown;
      };
      if (typeof amount !== 'string' || !/^\d+$/.test(amount))
        throw new ServiceUnavailableException(
          'The Cardano gateway returned no DRep voting power.',
        );
      return formatLovelaceAsAda(BigInt(amount));
    } catch (error) {
      if (error instanceof HttpException && error.getStatus() === 404)
        return null;
      throw error;
    }
  }
  private async remember(
    pollId: string,
    row: BudgetRecord,
    drepId: string,
    power: string | null,
    manager: EntityManager,
  ) {
    await manager.query(
      'INSERT INTO budget_response_weight(response_id,poll_id,drep_id,power_ada) VALUES($1,$2,$3,$4) ON CONFLICT(response_id) DO UPDATE SET poll_id=$2,drep_id=$3,power_ada=$4,recorded_at=clock_timestamp()',
      [row.id, pollId, drepId, power],
    );
  }
  async createComment(
    proposalId: string,
    input: BudgetCommentInput,
    session: Signature,
  ) {
    await this.principal(session);
    return this.withPoll(proposalId, async (poll, manager, beginMutation) => {
      const p = await this.principal(session);
      await this.open(proposalId);
      this.assertLocalPoll(poll, proposalId);
      if (input.data.comment_parent_id) {
        const parent = readBudgetRecord(
          await this.get(`/comments/${input.data.comment_parent_id}`, {}),
        );
        if (
          parent.id !== input.data.comment_parent_id ||
          identifier(parent.attributes.bd_proposal_id) !== proposalId
        )
          throw new BadRequestException(
            'The parent comment does not belong to this proposal.',
          );
      }
      const expected = {
        source: this.configuredBase(),
        proposalId,
        parentId: input.data.comment_parent_id ?? null,
        content: input.data.comment_text,
      };
      const previous = await this.commentUploads?.claim(
        expected,
        session.stakeKey,
      );
      if (previous) {
        const response = await this.get(`/comments/${previous}`, {});
        const verified = verifyBudgetComment(response, expected);
        if (verified.externalId !== previous)
          throw new BadGatewayException(
            'The proposal service returned a different comment.',
          );
        return this.publishedReceipt(
          manager,
          response,
          verified,
          session.stakeKey,
        );
      }
      try {
        await beginMutation();
      } catch (error) {
        await this.commentUploads?.refused(expected, session.stakeKey);
        throw error;
      }
      let response: unknown;
      try {
        response = await this.send(
          'post',
          '/comments',
          {
            data: {
              bd_proposal_id: proposalId,
              comment_text: input.data.comment_text,
              ...(input.data.comment_parent_id
                ? { comment_parent_id: input.data.comment_parent_id }
                : {}),
              ...(p.ownedDrepId ? { drep_id: p.ownedDrepId } : {}),
            },
          },
          p.govTool.accessToken,
        );
      } catch (error) {
        if (error instanceof BudgetUpstreamRefusal)
          await this.commentUploads?.refused(expected, session.stakeKey);
        throw error;
      }
      const verified = verifyBudgetComment(response, expected);
      if (!this.commentUploads) return response;
      return this.publishedReceipt(
        manager,
        response,
        verified,
        session.stakeKey,
      );
    });
  }

  /** Records the verified receipt, ties its uploads and returns the decorated comment. */
  private async publishedReceipt(
    manager: EntityManager,
    response: unknown,
    verified: VerifiedBudgetComment,
    stakeKey: string,
  ) {
    const uploads = this.commentUploads;
    if (!uploads)
      throw new ServiceUnavailableException(
        'Budget image uploads are unavailable.',
      );
    const publication = await uploads.remember(
      verified,
      stakeKey,
      this.apiOrigin,
    );
    await uploads.bind(manager, publication);
    const [data] = await uploads.decorate(
      verified.source,
      verified.proposalId,
      [readBudgetRecord(response)],
      manager,
    );
    return { ...(response as object), data };
  }

  async uploadCommentImage(
    proposalId: string,
    file: Express.Multer.File,
    session: Signature,
  ) {
    await this.principal(session);
    return this.withPoll(proposalId, async (poll) => {
      await this.principal(session);
      await this.open(proposalId);
      this.assertLocalPoll(poll, proposalId);
      if (!this.uploads)
        throw new ServiceUnavailableException(
          'Budget image uploads are unavailable.',
        );
      return this.uploads.upload(file, session.stakeKey, {
        kind: 'budget-comment',
        budget: { source: this.base, proposalId },
      });
    });
  }

  async commentReceipts(proposalId: string, response: unknown) {
    const page = readBudgetPage(response);
    return {
      ...(response as object),
      data: this.commentUploads
        ? await this.commentUploads.decorate(this.base, proposalId, page.data)
        : page.data.map((row) => ({
            ...row,
            attributes: { ...row.attributes, tiedUploadIds: [], uploads: [] },
          })),
    };
  }
  private withPoll<T>(
    proposalId: string,
    operation: (
      poll: RegistryPoll,
      manager: EntityManager,
      beginMutation: () => Promise<void>,
    ) => Promise<T>,
  ) {
    if (!this.registry)
      throw new ServiceUnavailableException(
        'The local poll authority is unavailable.',
      );
    return this.registry.withCurrent(proposalId, operation);
  }
  private assertLocalPoll(
    poll: RegistryPoll,
    proposalId: string,
    pollId?: string,
  ) {
    if (poll.proposalId !== proposalId || (pollId && poll.pollId !== pollId))
      throw new BadRequestException(
        'This poll does not belong to this proposal.',
      );
    if (!poll.open) throw new ForbiddenException('This poll is closed.');
  }

  async createVote(
    proposalId: string,
    input: BudgetVoteInput,
    session: Signature,
  ) {
    return this.mutate(
      'post',
      proposalId,
      input.data.vote_result,
      session,
      input.data.bd_poll_id,
    );
  }
  async changeVote(
    proposalId: string,
    input: BudgetChangeInput,
    session: Signature,
  ) {
    return this.mutate('put', proposalId, input.data.vote_result, session);
  }
  async withdrawVote(proposalId: string, session: Signature) {
    return this.mutate('delete', proposalId, undefined, session);
  }
  private async mutate(
    method: 'post' | 'put' | 'delete',
    proposalId: string,
    result: boolean | undefined,
    session: Signature,
    pollId?: string,
  ) {
    const p = await this.principal(session);
    if (!p.ownedDrepId)
      throw new ForbiddenException('Only a DRep may respond to this poll.');
    await this.open(proposalId);
    return this.withPoll(proposalId, async (poll, manager, beginMutation) => {
      const current = await this.principal(session);
      if (!sameDrep(current.ownedDrepId, p.ownedDrepId))
        throw new ForbiddenException('Ownership changed. Try again.');
      await this.open(proposalId);
      this.assertLocalPoll(poll, proposalId, pollId);
      const own = poll.responses.find(
        (r) => r.drepKey === identityKey(current.ownedDrepId),
      );
      if (method === 'post' && own)
        throw new ForbiddenException('You have already responded.');
      if (method !== 'post' && !own)
        throw new ForbiddenException(
          'There is no response owned by this session.',
        );
      if (method === 'delete') {
        await beginMutation();
        await this.send(
          'delete',
          `/bd-poll-votes/${own.id}`,
          undefined,
          current.govTool.accessToken,
        );
        await manager.query(
          'DELETE FROM budget_response_weight WHERE response_id=$1',
          [own.id],
        );
        await manager.query(
          'DELETE FROM budget_poll_registry_response WHERE response_id=$1',
          [own.id],
        );
        return { withdrawn: true };
      }
      const power = await this.power(current.ownedDrepId);
      if (power === null)
        throw new ServiceUnavailableException(
          'Current DRep power is unavailable.',
        );
      await beginMutation();
      const response = await this.send(
        method,
        method === 'post' ? '/bd-poll-votes' : `/bd-poll-votes/${own.id}`,
        {
          data: {
            ...(method === 'post' ? { bd_poll_id: poll.pollId } : {}),
            vote_result: result,
            drep_id: current.ownedDrepId,
            drep_voting_power: power,
          },
        },
        current.govTool.accessToken,
      );
      const saved = readBudgetRecord(response);
      if (
        identifier(saved.attributes.bd_poll_id) !== poll.pollId ||
        !sameDrep(identifier(saved.attributes.drep_id), current.ownedDrepId) ||
        saved.attributes.vote_result !== result ||
        (method === 'put' && saved.id !== own.id)
      )
        throw new BadGatewayException(
          'The proposal service returned a different response.',
        );
      await this.remember(
        poll.pollId,
        saved,
        current.ownedDrepId,
        power,
        manager,
      );
      await manager.query(
        'INSERT INTO budget_poll_registry_response(poll_id,response_id,drep_key,vote) VALUES($1,$2,$3,$4) ON CONFLICT(poll_id,drep_key) DO UPDATE SET response_id=$2,vote=$4',
        [poll.pollId, saved.id, identityKey(current.ownedDrepId), result],
      );
      return response;
    });
  }

  async eligibility(
    proposalId: string,
    session?: Signature,
  ): Promise<BudgetEligibility> {
    const result = await this.baseEligibility(proposalId, session);
    let drepName: string | null = null;
    if (result.drepId) {
      const drep = await this.db.getRepository(Drep).findOne({
        where: [{ drepId: result.drepId }, { hex: result.drepId }],
        select: { metadata: true },
      });
      drepName = pollDrepName(drep?.metadata);
    }
    return {
      ...result,
      ...pollResponseMetadata(result.reason, this.network),
      drepName,
      signing: session
        ? { stakeKey: session.stakeKey, drepId: result.drepId }
        : null,
    };
  }
  private async baseEligibility(
    proposalId: string,
    session?: Signature,
  ): Promise<BudgetEligibility> {
    const empty: BudgetEligibility = {
      canComment: false,
      canRespond: false,
      canChange: false,
      canWithdraw: false,
      reason: 'signed_out',
      pollId: null,
      drepId: null,
      votingPowerAda: null,
      response: null,
    };
    if (!this.cycles) return { ...empty, reason: 'unavailable' };
    const cycleOpen = await this.cycles.isOpen(proposalId);
    if (!session)
      return cycleOpen ? empty : { ...empty, reason: 'poll_closed' };
    const raw = await this.sessions?.resolve(session);
    if (!raw)
      return {
        ...empty,
        reason: cycleOpen ? 'govtool_sign_in_needed' : 'poll_closed',
      };
    const needsSignIn = !usableGovTool(raw.govTool);
    if (needsSignIn && cycleOpen)
      return {
        ...empty,
        reason: 'govtool_sign_in_needed',
        drepId: raw.ownedDrepId,
      };
    // The provider independently rechecks Owner proofs, including when its GovTool token has expired.
    const p = needsSignIn ? raw : await this.principal(session, raw);
    if (!this.registry)
      return { ...empty, reason: 'unavailable', drepId: p.ownedDrepId };
    try {
      return await this.withPoll(proposalId, async (poll) => {
        if (poll.proposalId !== proposalId)
          return { ...empty, reason: 'unavailable' };
        const own = p.ownedDrepId
          ? poll.responses.find((r) => r.drepKey === identityKey(p.ownedDrepId))
          : undefined;
        if (!cycleOpen || !poll.open)
          return {
            ...empty,
            reason: 'poll_closed',
            drepId: p.ownedDrepId,
            pollId: poll.pollId,
            response: own ? { id: own.id, vote_result: own.vote } : null,
          };
        return {
          ...empty,
          pollId: poll.pollId,
          canComment: true,
          canRespond: !!p.ownedDrepId && !own,
          canChange: !!own,
          canWithdraw: !!own,
          reason: !p.ownedDrepId
            ? 'not_a_drep'
            : own
              ? 'already_responded'
              : null,
          drepId: p.ownedDrepId,
          votingPowerAda: await this.power(p.ownedDrepId),
          response: own ? { id: own.id, vote_result: own.vote } : null,
        };
      });
    } catch (error) {
      if (error instanceof ServiceUnavailableException)
        return { ...empty, reason: 'unavailable', drepId: p.ownedDrepId };
      throw error;
    }
  }

  async tally(proposalId: string): Promise<BudgetTally> {
    const byProposal = typeof this.snapshots?.readProposal === 'function';
    const stored = await this.snapshots?.readProposal?.(proposalId);
    if (stored) return finalTally(stored, proposalId);
    const [{ at }] = await this.db.query<{ at: Date }[]>(
      'SELECT clock_timestamp() AS at',
    );
    const poll = await this.poll(proposalId);
    const open = this.cycles ? await this.cycles.isOpen(proposalId) : false;
    if (!open && !byProposal) {
      const final = await this.snapshots?.read(proposalId, poll.id);
      if (final) return finalTally(final, proposalId, poll.id);
    }
    const allRows = await this.responses(poll.id);
    const rows = allRows.filter(
      (row) =>
        row.attributes.withdrawn !== true &&
        row.attributes.status !== 'withdrawn',
    );
    await this.db.query(
      'DELETE FROM budget_response_weight WHERE poll_id=$1 AND NOT(response_id=ANY($2::text[])) AND recorded_at<=$3',
      [poll.id, rows.map((r) => r.id), at],
    );
    const pending = !open;
    let weights: {
      response_id: string;
      drep_id: string;
      power_ada: string | null;
    }[] = [];
    if (!pending && this.registry) {
      try {
        weights = await this.withPoll(proposalId, async (local, manager) => {
          if (
            local.pollId !== poll.id ||
            !local.open ||
            local.responses.length !== rows.length
          )
            return [];
          const active = new Map(rows.map((r) => [r.id, r]));
          if (
            local.responses.some((r) => {
              const upstream = active.get(r.id);
              return (
                !upstream ||
                r.drepKey !==
                  identityKey(identifier(upstream.attributes.drep_id)) ||
                r.vote !== upstream.attributes.vote_result
              );
            })
          )
            return [];
          return manager.query(
            'SELECT response_id,drep_id,power_ada FROM budget_response_weight WHERE poll_id=$1',
            [poll.id],
          );
        });
      } catch (error) {
        if (!(error instanceof ServiceUnavailableException)) throw error;
      }
    }

    const byId = new Map(weights.map((w) => [w.response_id, w]));
    const sides = [
      { count: 0, power: 0n, unknown: 0 },
      { count: 0, power: 0n, unknown: 0 },
    ];
    for (const row of rows) {
      const side = sides[row.attributes.vote_result === true ? 0 : 1];
      side.count++;
      const w = byId.get(row.id);
      const power =
        w && sameDrep(w.drep_id, identifier(row.attributes.drep_id))
          ? decimal(w.power_ada)
          : null;
      if (power === null) side.unknown++;
      else side.power += microAda(power);
    }
    const total = sides[0].power + sides[1].power;
    const side = (s: (typeof sides)[number]) => ({
      count: s.count,
      powerAda: pending ? null : formatLovelaceAsAda(s.power),
      unknownPowerCount: s.unknown,
      sharePercent:
        pending || total === 0n
          ? null
          : (Number((s.power * 1000000n) / total) / 10000).toFixed(4),
    });
    const responders = allRows.map((row) => {
      const withdrawn =
        row.attributes.withdrawn === true ||
        row.attributes.status === 'withdrawn';
      const drepId = identifier(row.attributes.drep_id);
      const weight = byId.get(row.id);
      const power =
        !pending && !withdrawn && weight && sameDrep(weight.drep_id, drepId)
          ? decimal(weight.power_ada)
          : null;
      return {
        id: row.id,
        withdrawn,
        drepId,
        vote: row.attributes.vote_result === true,
        createdAt:
          typeof row.attributes.createdAt === 'string'
            ? row.attributes.createdAt
            : null,
        powerAda: power,
        sharePercent:
          power === null || total === 0n
            ? null
            : (Number((microAda(power) * 1000000n) / total) / 10000).toFixed(4),
      };
    });
    return {
      proposalId,
      pollId: poll.id,
      state: pending ? 'pending' : 'live',
      snapshot: null,
      totalPowerAda: pending ? null : formatLovelaceAsAda(total),
      responders,
      shareBasis: 'known_power',
      yes: side(sides[0]),
      no: side(sides[1]),
    };
  }
}
