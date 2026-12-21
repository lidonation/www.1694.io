import { DRep } from '@emurgo/cardano-serialization-lib-nodejs';
import { HttpException, Injectable, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request, Response } from 'express';
import { DataSource } from 'typeorm';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { gatewayDrepNames } from '../drep/gateway-drep-names';
import { CardanoSignerService } from './cardano-signer.service';
import { committeeInForce, seatsHeldBy } from '../governance/committee-gateway';
import { committeeHotKey, poolKey } from './role-credential';
import {
  REMEMBERED_SESSION_LIFETIME_SECONDS,
  sessionCookieOptions,
  singleCookie,
} from './session-cookie';
import {
  GOVERNANCE_COOKIE,
  governanceClaimsSchema,
  governanceRoleCookie,
  governanceRoleSchema,
  votingCenterRoleSchema,
  type VotingCenterRole,
  type GovernanceIdentity,
  type GovernanceLogin,
  type GovernanceRole,
  type GovernanceSessionView,
  type SessionPool,
} from './governance-session.contract';

const audience = '1694-voting-center';
/** A verified role lasts an hour, or two weeks when the person asked to stay signed in. */
const ROLE_SESSION_SECONDS = 60 * 60;
export const governanceSessionLifetime = (rememberMe?: boolean) =>
  rememberMe === true
    ? REMEMBERED_SESSION_LIFETIME_SECONDS
    : ROLE_SESSION_SECONDS;
const refuse = (code: string, status = 403): never => {
  throw new HttpException({ code, message: code }, status);
};
const label = (value: unknown) =>
  typeof value === 'string' && value.trim() ? value.trim() : null;
/** Labels never hold up a sign-in: past this, the screen names the DRep and pool by ID. */
const labelDeadlineMs = 2000;
/** Pool labels change rarely; one gateway read per pool per window, not per session read. */
const poolLabelTtlMs = 10 * 60 * 1000;
const poolLabelCacheSize = 1000;

@Injectable()
export class GovernanceSessionService {
  private readonly logger = new Logger(GovernanceSessionService.name);
  private readonly poolLabels = new Map<
    string,
    { until: number; pool: SessionPool }
  >();

  constructor(
    private readonly jwt: JwtService,
    private readonly chain: BlockfrostService,
    private readonly signer: CardanoSignerService,
    private readonly db: DataSource,
  ) {}

  private async ledger<T>(query: () => Promise<T>): Promise<T | null> {
    try {
      return await query();
    } catch (error) {
      if (error instanceof HttpException && error.getStatus() === 404)
        return null;
      return refuse('chain_unavailable', 503);
    }
  }

  private async currentEpoch(): Promise<number> {
    const latest = await this.ledger<unknown>(() =>
      this.chain.getLatestEpoch(),
    );
    const epoch =
      latest && typeof latest === 'object' && 'epoch' in latest
        ? latest.epoch
        : undefined;
    if (typeof epoch !== 'number' || !Number.isSafeInteger(epoch) || epoch < 0)
      return refuse('chain_unavailable', 503);
    return epoch;
  }

  /** Registered, and not retired: a retirement takes effect at its epoch and a later registration cancels it. */
  private async poolEligible(poolId: string) {
    if (!poolKey(poolId)) return refuse('governance_sign_in_required', 401);
    const pool = await this.ledger<unknown>(() => this.chain.getPool(poolId));
    if (pool === null) return refuse('pool_not_registered');
    if (
      typeof pool !== 'object' ||
      !('retirement' in pool) ||
      !Array.isArray(pool.retirement)
    )
      return refuse('chain_unavailable', 503);
    if (!pool.retirement.length) return;
    const updates = await this.ledger<unknown>(() =>
      this.chain.getPoolUpdates(poolId),
    );
    const latest = Array.isArray(updates) ? (updates[0] as unknown) : undefined;
    if (
      !latest ||
      typeof latest !== 'object' ||
      !('action' in latest) ||
      !('tx_hash' in latest) ||
      !('cert_index' in latest) ||
      typeof latest.tx_hash !== 'string'
    )
      return refuse('chain_unavailable', 503);
    if (latest.action === 'registered') return;
    if (latest.action !== 'deregistered')
      return refuse('chain_unavailable', 503);
    const txHash = latest.tx_hash;
    const retirements = await this.ledger<unknown>(() =>
      this.chain.getPoolRetirements(txHash),
    );
    const retirement = Array.isArray(retirements)
      ? (retirements as unknown[]).find(
          (row): row is { retiring_epoch: number } =>
            !!row &&
            typeof row === 'object' &&
            'pool_id' in row &&
            'cert_index' in row &&
            'retiring_epoch' in row &&
            row.pool_id === poolId &&
            row.cert_index === latest.cert_index &&
            Number.isSafeInteger(row.retiring_epoch),
        )
      : undefined;
    if (!retirement) return refuse('chain_unavailable', 503);
    if (retirement.retiring_epoch <= (await this.currentEpoch()))
      return refuse('pool_retired');
  }

  /** The hot credential must be the newest authorisation of a member of the committee in force. */
  private async committeeEligible(credential: string) {
    const hot = committeeHotKey(credential);
    if (!hot) return refuse('governance_sign_in_required', 401);
    if (hot.script) return refuse('committee_script_hot_credential');
    const epoch = await this.currentEpoch();
    const committee = await committeeInForce(this.chain, epoch);
    if (!committee || !Array.isArray(committee.members))
      return refuse('chain_unavailable', 503);
    if (committee.no_confidence) return refuse('committee_no_confidence');
    const seats = seatsHeldBy(committee, hot);
    if (
      seats.some(
        (seat) =>
          seat.status === 'authorized' && seat.expiration_epoch >= epoch,
      )
    )
      return;
    if (seats.some((seat) => seat.status === 'resigned'))
      return refuse('committee_member_resigned');
    if (
      seats.some(
        (seat) => seat.status === 'expired' || seat.expiration_epoch < epoch,
      )
    )
      return refuse('committee_term_expired');
    return refuse('hot_credential_not_authorised');
  }

  private async eligible(
    identity: GovernanceIdentity,
    audience: 'none' | 'optional' | 'required' = 'none',
  ): Promise<{ delegatedTo?: string; poolId: string | null }> {
    const none = { poolId: null };
    if (identity.role === 'spo') {
      await this.poolEligible(identity.credential);
      return none;
    }
    if (identity.role === 'committee') {
      await this.committeeEligible(identity.credential);
      return none;
    }
    if (identity.role === 'keyholder') return none;
    if (identity.role === 'stakeholder') {
      const account = await this.ledger<unknown>(() =>
        this.chain.getStakeAddressInfo(identity.credential),
      );
      if (account === null) return refuse('not_delegated');
      if (
        typeof account !== 'object' ||
        !('active' in account) ||
        typeof account.active !== 'boolean'
      )
        return refuse('chain_unavailable', 503);
      if (!account.active) return refuse('not_delegated');
      if (
        !('pool_id' in account) ||
        (account.pool_id !== null &&
          (typeof account.pool_id !== 'string' || !poolKey(account.pool_id))) ||
        !('drep_id' in account) ||
        (account.drep_id !== null &&
          (typeof account.drep_id !== 'string' || !account.drep_id))
      )
        return refuse('chain_unavailable', 503);
      if (account.pool_id === null && account.drep_id === null)
        return refuse('not_delegated');
      if (
        typeof account.drep_id === 'string' &&
        !['drep_always_abstain', 'drep_always_no_confidence'].includes(
          account.drep_id,
        )
      ) {
        try {
          DRep.from_bech32(account.drep_id);
        } catch {
          return refuse('chain_unavailable', 503);
        }
      }
      if (audience === 'none') return none;
      try {
        return await this.delegation(account);
      } catch (error) {
        if (!(error instanceof HttpException)) throw error;
        if (error.getStatus() === 403) {
          if (audience === 'required') return refuse('wrong_governance_role');
          return none;
        }
        if (audience === 'optional' && error.getStatus() === 503) return none;
        throw error;
      }
    }
    if (identity.role === 'delegator') {
      return this.delegation(
        await this.ledger<unknown>(() =>
          this.chain.getStakeAddressInfo(identity.credential),
        ),
      );
    }
    await this.registeredDrep(identity.credential);
    return none;
  }

  private async delegation(account: unknown) {
    let poolId: string | null = null;
    if (account === null) return refuse('not_delegated');
    if (typeof account !== 'object' || !('drep_id' in account))
      return refuse('chain_unavailable', 503);
    if (account.drep_id === null) return refuse('not_delegated');
    if (account.drep_id === 'drep_always_abstain')
      return refuse('always_abstain');
    if (account.drep_id === 'drep_always_no_confidence')
      return refuse('always_no_confidence');
    if (typeof account.drep_id !== 'string')
      return refuse('chain_unavailable', 503);
    if ('pool_id' in account && typeof account.pool_id === 'string')
      poolId = account.pool_id;
    return { delegatedTo: await this.registeredDrep(account.drep_id), poolId };
  }

  private async registeredDrep(drepId: string) {
    try {
      drepId = DRep.from_bech32(drepId).to_bech32(true);
    } catch {
      return refuse('chain_unavailable', 503);
    }
    const record = await this.ledger<unknown>(() =>
      this.chain.getDRepInfo(drepId),
    );
    if (record === null) return refuse('drep_not_registered');
    if (typeof record !== 'object' || !('retired' in record))
      return refuse('chain_unavailable', 503);
    if (record.retired === true) return refuse('drep_retired');
    if (record.retired !== false) return refuse('chain_unavailable', 503);
    return drepId;
  }

  /**
   * Who sees a delegator's signal: their DRep by name and their pool (spec 25,
   * section 7.5). Labels only, so a failed read names them by ID and never
   * refuses the session.
   */
  private async audience(drepId: string, poolId: string | null) {
    const [drepName, pool] = await Promise.all([
      this.withinDeadline('DRep name', this.drepName(drepId), null),
      poolId
        ? this.withinDeadline('Pool metadata', this.pool(poolId), {
            id: poolId,
            name: null,
            ticker: null,
          })
        : null,
    ]);
    return { drepName, pool };
  }

  private async withinDeadline<T>(
    what: string,
    read: Promise<T>,
    fallback: T,
  ): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<T>((resolve) => {
      timer = setTimeout(() => {
        this.logger.warn(`${what} read passed ${labelDeadlineMs}ms`);
        resolve(fallback);
      }, labelDeadlineMs);
    });
    try {
      return await Promise.race([read, late]);
    } finally {
      clearTimeout(timer);
    }
  }

  /** The DRep's name from its on-chain metadata; gatewayDrepNames never throws. */
  private async drepName(drepId: string): Promise<string | null> {
    return (await gatewayDrepNames(this.chain, [drepId])).get(drepId) ?? null;
  }

  private async pool(id: string): Promise<SessionPool> {
    const cached = this.poolLabels.get(id);
    if (cached && cached.until > Date.now()) return cached.pool;
    let pool: SessionPool;
    try {
      const metadata = await this.chain.getPoolMetadata(id);
      const fields = (
        metadata && typeof metadata === 'object' ? metadata : {}
      ) as Record<string, unknown>;
      pool = { id, name: label(fields.name), ticker: label(fields.ticker) };
    } catch (error) {
      if (!(error instanceof HttpException && error.getStatus() === 404)) {
        this.logger.warn(`Pool metadata unavailable: ${String(error)}`);
        return { id, name: null, ticker: null };
      }
      pool = { id, name: null, ticker: null };
    }
    // Only answers are kept (a 404 is one): a failed read is retried next time.
    this.poolLabels.delete(id);
    if (this.poolLabels.size >= poolLabelCacheSize) {
      const [oldest] = this.poolLabels.keys();
      this.poolLabels.delete(oldest);
    }
    this.poolLabels.set(id, { until: Date.now() + poolLabelTtlMs, pool });
    return pool;
  }

  async login(input: GovernanceLogin) {
    const { role, credential, networkId } =
      await this.signer.verifyGovernanceChallenge(input);
    const identity = { role, credential };
    const { delegatedTo, poolId } = await this.eligible(identity, 'optional');
    const iat = Math.floor(Date.now() / 1000);
    const lifetime = governanceSessionLifetime(input.rememberMe);
    const token = await this.jwt.signAsync(
      { role, credential, networkId, iat },
      { audience, expiresIn: lifetime },
    );
    const session: GovernanceSessionView = {
      role,
      credential,
      delegatedTo,
      ...(delegatedTo && (await this.audience(delegatedTo, poolId))),
      expiresAt: new Date((iat + lifetime) * 1000).toISOString(),
    };
    return { token, lifetime, session };
  }

  async clearLinkedRoles(request: Request, response: Response) {
    const names = [
      GOVERNANCE_COOKIE,
      governanceRoleCookie('drep'),
      governanceRoleCookie('stakeholder'),
    ];
    await Promise.all(
      names.map(async (name) => {
        const token = singleCookie(request, name);
        if (!token) return;
        try {
          const claims = governanceClaimsSchema.safeParse(
            await this.jwt.verifyAsync(token, { audience }),
          );
          if (claims.success && claims.data.linked)
            response.clearCookie(name, sessionCookieOptions);
        } catch {
          // Missing or expired sessions do not authorize anything.
        }
      }),
    );
  }

  /** The linked account is resolved by the server, never taken from login input. */
  async issueLinkedRoles(
    link: { drepId: string; stakeKey: string },
    active: 'drep' | 'stakeholder',
    lifetime: number,
    response: Response,
  ) {
    const networkId = this.signer.configuredNetworkId();
    const roles = [
      { role: 'drep', credential: link.drepId },
      { role: 'stakeholder', credential: link.stakeKey },
    ] as const;
    const tokens = await Promise.all(
      roles.map((identity) =>
        this.jwt.signAsync(
          { ...identity, networkId, linked: true },
          { audience, expiresIn: lifetime },
        ),
      ),
    );
    const options = { ...sessionCookieOptions, maxAge: lifetime * 1000 };
    roles.forEach(({ role }, i) => {
      response.cookie(governanceRoleCookie(role), tokens[i], options);
      if (role === active)
        response.cookie(GOVERNANCE_COOKIE, tokens[i], options);
    });
  }

  /**
   * Use for every role-specific Voting Center operation, not just for rendering.
   * A named role is authorized by its own proof, whichever role is active.
   */
  async require(request: Request, expectedRole?: VotingCenterRole) {
    const { session } = await this.sessionFromToken(
      (expectedRole && this.roleProof(request, expectedRole)) ??
        singleCookie(request, GOVERNANCE_COOKIE),
      expectedRole,
      true,
    );
    const role = votingCenterRoleSchema.safeParse(
      session.role === 'stakeholder' ? 'delegator' : session.role,
    );
    if (!role.success) return refuse('wrong_governance_role');
    return { ...session, role: role.data };
  }

  /**
   * Like `require`, for notification settings and the inbox: a stake key
   * delegated to Always Abstain, Always No Confidence or only to a pool still
   * acts as a delegator, since following DReps and hearing about new actions
   * need no DRep of its own.
   */
  async requireNotificationOwner(
    request: Request,
    expectedRole?: VotingCenterRole,
  ) {
    const { session } = await this.sessionFromToken(
      (expectedRole && this.roleProof(request, expectedRole)) ??
        singleCookie(request, GOVERNANCE_COOKIE),
      expectedRole,
      true,
      false,
      false,
      true,
    );
    const role = votingCenterRoleSchema.safeParse(
      session.role === 'stakeholder' ? 'delegator' : session.role,
    );
    if (!role.success) return refuse('wrong_governance_role');
    return { ...session, role: role.data };
  }

  /**
   * Every Voting Center identity this browser holds a valid proof for, active
   * role first. Refused roles are left out; with none, the active role's
   * refusal is thrown.
   */
  async verifiedIdentities(request: Request) {
    // Read in parallel; a role without its own proof re-reads the active one, so results are de-duplicated.
    const results = await Promise.allSettled(
      [undefined, ...votingCenterRoleSchema.options].map((role) =>
        this.require(request, role),
      ),
    );
    const identities: Awaited<ReturnType<typeof this.require>>[] = [];
    let refusal: unknown;
    for (const result of results) {
      if (result.status === 'rejected') {
        if (!(result.reason instanceof HttpException)) throw result.reason;
        refusal ??= result.reason;
        continue;
      }
      const identity = result.value;
      if (
        !identities.some(
          (seen) =>
            seen.role === identity.role &&
            seen.credential === identity.credential,
        )
      )
        identities.push(identity);
    }
    if (!identities.length) throw refusal;
    return identities;
  }

  /** A stakeholder proof acts as a delegator, so it backs a delegator action too. */
  private roleProof(request: Request, role: VotingCenterRole) {
    const own = singleCookie(request, governanceRoleCookie(role));
    if (own || role !== 'delegator') return own;
    return singleCookie(request, governanceRoleCookie('stakeholder'));
  }

  /** Settlement only: fee rows are scoped to this verified role and credential. */
  async requireFeeSettlement(request: Request, hash: string) {
    const { session } = await this.sessionFromToken(
      singleCookie(request, GOVERNANCE_COOKIE),
    );
    if (session.role !== 'stakeholder' && session.role !== 'delegator')
      return session;
    // The same stake proof can build under the other role. Never trust a client-supplied role.
    const role = session.role === 'stakeholder' ? 'delegator' : 'stakeholder';
    const [alternate]: { role: string }[] = await this.db.query(
      `SELECT role FROM voting_center_fee_transaction
       WHERE tx_hash = $1 AND credential = $2 AND role = $3`,
      [hash, session.credential, role],
    );
    if (!alternate) return session;
    const identity = { role, credential: session.credential } as const;
    await this.eligible(identity);
    return identity;
  }

  /** Adapt legacy Delegator sessions to CIP-179’s Stakeholder credential. */
  async requireSurvey(request: Request) {
    const { session } = await this.sessionFromToken(
      singleCookie(request, GOVERNANCE_COOKIE),
    );
    if (session.role !== 'delegator') return session;
    const stakeholder = { ...session, role: 'stakeholder' as const };
    await this.eligible(stakeholder);
    return stakeholder;
  }

  /** Only stakeholders who also satisfy the existing Delegator rule can use its quota. */
  async requireSurveySponsorship(identity: GovernanceIdentity) {
    if (identity.role === 'keyholder') return refuse('sponsorship_unavailable');
    if (identity.role === 'stakeholder')
      await this.eligible({ ...identity, role: 'delegator' });
  }

  /** The session for the browser to render: `require` plus who sees a delegator's signal. */
  async current(request: Request): Promise<GovernanceSessionView> {
    const { session, poolId } = await this.sessionFromToken(
      singleCookie(request, GOVERNANCE_COOKIE),
      undefined,
      false,
      true,
      true,
    );
    return session.delegatedTo
      ? { ...session, ...(await this.audience(session.delegatedTo, poolId)) }
      : session;
  }

  private async sessionFromToken(
    token: string | undefined | null,
    expectedRole?: GovernanceRole,
    votingCenterOnly = false,
    includeStakeAudience = false,
    listLinkedRoles = false,
    delegationOptional = false,
  ) {
    if (!token) return refuse('governance_sign_in_required', 401);
    let payload: unknown;
    try {
      payload = await this.jwt.verifyAsync(token, { audience });
    } catch {
      return refuse('governance_sign_in_required', 401);
    }
    const claims = governanceClaimsSchema.safeParse(payload);
    if (
      !claims.success ||
      claims.data.networkId !== this.signer.configuredNetworkId()
    )
      return refuse('governance_sign_in_required', 401);
    const { role, credential, exp } = claims.data;
    const votingRole = role === 'stakeholder' ? 'delegator' : role;
    if (
      (expectedRole &&
        expectedRole !== (votingCenterOnly ? votingRole : role)) ||
      (votingCenterOnly &&
        !votingCenterRoleSchema.safeParse(votingRole).success)
    )
      return refuse('wrong_governance_role');
    const identity = { role, credential };
    const stakeAudience = includeStakeAudience ? 'optional' : 'none';
    const { delegatedTo, poolId } = await this.eligible(
      identity,
      votingCenterOnly
        ? delegationOptional
          ? 'optional'
          : 'required'
        : stakeAudience,
    ).catch((error: unknown) => {
      // A linked profile can be signed in without gaining ineligible governance actions.
      if (
        listLinkedRoles &&
        claims.data.linked &&
        role === 'stakeholder' &&
        error instanceof HttpException &&
        error.getStatus() === 403
      )
        return { delegatedTo: undefined, poolId: null };
      throw error;
    });
    return {
      session: {
        role,
        credential,
        delegatedTo,
        expiresAt: new Date(exp * 1000).toISOString(),
      },
      poolId,
    };
  }

  async roles(request: Request) {
    const roles = await Promise.all(
      governanceRoleSchema.options.map(async (role) => {
        const token = singleCookie(request, governanceRoleCookie(role));
        if (!token) return null;
        try {
          // A stakeholder lists its delegation, so a client can tell whether it acts as a delegator.
          return (await this.sessionFromToken(token, role, false, true, true))
            .session;
        } catch (error) {
          if (
            error instanceof HttpException &&
            [401, 403].includes(error.getStatus())
          )
            return null;
          throw error;
        }
      }),
    );
    return roles.filter((role) => role !== null);
  }

  async switchRole(request: Request, role: GovernanceRole) {
    const token = singleCookie(request, governanceRoleCookie(role));
    const { session, poolId } = await this.sessionFromToken(
      token,
      role,
      false,
      true,
      true,
    );
    return {
      token,
      session: session.delegatedTo
        ? { ...session, ...(await this.audience(session.delegatedTo, poolId)) }
        : session,
      maxAge: Math.max(0, Date.parse(session.expiresAt) - Date.now()),
    };
  }
}
