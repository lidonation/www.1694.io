import { DRep } from '@emurgo/cardano-serialization-lib-nodejs';
import { HttpException, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { CardanoSignerService } from './cardano-signer.service';
import { committeeInForce } from '../governance/committee-gateway';
import { committeeHotKey, poolKey } from './role-credential';
import { singleCookie } from './session-cookie';
import {
  GOVERNANCE_COOKIE,
  governanceClaimsSchema,
  governanceRoleCookie,
  governanceRoleSchema,
  type GovernanceIdentity,
  type GovernanceLogin,
  type GovernanceRole,
} from './governance-session.contract';

const audience = '1694-voting-center';
const lifetime = 60 * 60;
const refuse = (code: string, status = 403): never => {
  throw new HttpException({ code, message: code }, status);
};

@Injectable()
export class GovernanceSessionService {
  constructor(
    private readonly jwt: JwtService,
    private readonly chain: BlockfrostService,
    private readonly signer: CardanoSignerService,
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
    const seats = committee.members.filter((member) => {
      const key = member.hot_id ? committeeHotKey(member.hot_id) : null;
      return key && !key.script && key.hash === hot.hash;
    });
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

  private async eligible(identity: GovernanceIdentity) {
    if (identity.role === 'spo') return this.poolEligible(identity.credential);
    if (identity.role === 'committee')
      return this.committeeEligible(identity.credential);
    let drepId = identity.credential;
    if (identity.role === 'delegator') {
      const account = await this.ledger<unknown>(() =>
        this.chain.getStakeAddressInfo(identity.credential),
      );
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
      drepId = account.drep_id;
    }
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
    return identity.role === 'delegator' ? drepId : undefined;
  }

  async login(input: GovernanceLogin) {
    const { role, credential, networkId } =
      await this.signer.verifyGovernanceChallenge(input);
    const delegatedTo = await this.eligible({ role, credential });
    const iat = Math.floor(Date.now() / 1000);
    const token = await this.jwt.signAsync(
      { role, credential, networkId, iat },
      { audience, expiresIn: lifetime },
    );
    return {
      token,
      lifetime,
      session: {
        role,
        credential,
        delegatedTo,
        expiresAt: new Date((iat + lifetime) * 1000).toISOString(),
      },
    };
  }

  /** Use for every role-specific Voting Center operation, not just for rendering. */
  async require(request: Request, expectedRole?: GovernanceRole) {
    return this.sessionFromToken(
      singleCookie(request, GOVERNANCE_COOKIE),
      expectedRole,
    );
  }

  private async sessionFromToken(
    token: string | undefined | null,
    expectedRole?: GovernanceRole,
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
    if (expectedRole && expectedRole !== role)
      return refuse('wrong_governance_role');
    const delegatedTo = await this.eligible({ role, credential });
    return {
      role,
      credential,
      delegatedTo,
      expiresAt: new Date(exp * 1000).toISOString(),
    };
  }

  async roles(request: Request) {
    const roles = await Promise.all(
      governanceRoleSchema.options.map(async (role) => {
        const token = singleCookie(request, governanceRoleCookie(role));
        if (!token) return null;
        try {
          return await this.sessionFromToken(token, role);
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
    const session = await this.sessionFromToken(token, role);
    return {
      token,
      session,
      maxAge: Math.max(0, Date.parse(session.expiresAt) - Date.now()),
    };
  }
}
