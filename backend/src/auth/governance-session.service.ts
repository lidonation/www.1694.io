import { DRep } from '@emurgo/cardano-serialization-lib-nodejs';
import { HttpException, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { CardanoSignerService } from './cardano-signer.service';
import { singleCookie } from './session-cookie';
import {
  GOVERNANCE_COOKIE,
  governanceClaimsSchema,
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

  private async eligible(identity: GovernanceIdentity) {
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
    const token = singleCookie(request, GOVERNANCE_COOKIE);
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
}
