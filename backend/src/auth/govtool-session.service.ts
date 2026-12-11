import { z } from 'zod';
import { govtoolStakeIdentity, govtoolDrepIdentity } from './govtool-identity';
import type { Signature } from 'src/entities/signatures.entity';
import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  HttpException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpService } from '@nestjs/axios';
import { InjectDataSource } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { DataSource, type EntityManager } from 'typeorm';
import { firstValueFrom } from 'rxjs';
import type { Request } from 'express';
import { sessionCookieExtractor } from './session-cookie';
import { openGovtool, sealGovtool } from './govtool-session.crypto';
import type {
  GovtoolLogin,
  GovtoolSession,
  GovtoolStatus,
} from './govtool.contract';
import { verifyGovtoolProof } from './govtool-proof';
import { canonicalClaimDrep } from 'src/drep/claim-proof';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { snapshotDrepAlias } from '../governance/delegator-stake.sql';
import { GatewayGovernanceUnavailable } from '../blockfrost/gateway-governance';

const registrationDetail = z.object({
  drep_id: z.string(),
  active: z.boolean(),
  retired: z.boolean(),
  has_script: z.boolean(),
});

interface Proof {
  identifier: string;
  key: string;
  signature: string;
  message: string;
}
interface Credentials {
  jwt: string;
  refreshToken: string;
  expiresAt: number;
  stakeKey: string;
  drepId: string | null;
}
interface State {
  revoked?: boolean;
  stakeKey: string;
  staySignedIn: boolean;
  username?: string | null;
  challenge?: { identifier: string; message: string; expiresAt: number };
  credentials?: Credentials;
  drepProof?: Proof;
}

@Injectable()
export class GovtoolSessionService {
  private readonly key: Buffer;
  private readonly baseUrl: string;
  constructor(
    @InjectDataSource('default') private readonly db: DataSource,
    private readonly http: HttpService,
    config: ConfigService,
    private readonly jwt: JwtService,
    private readonly chain: BlockfrostService,
  ) {
    const encoded = config.get<string>('GOVTOOL_SESSION_ENCRYPTION_KEY') ?? '';
    if (!/^[a-fA-F0-9]{64}$/.test(encoded))
      throw new Error(
        'GOVTOOL_SESSION_ENCRYPTION_KEY must be 32 bytes encoded as hex',
      );
    this.key = Buffer.from(encoded, 'hex');
    this.baseUrl = config.get<string>('PDF_BASE_URL') ?? '';
    const url = new URL(this.baseUrl);
    if (url.protocol !== 'https:' || url.username || url.password)
      throw new Error('PDF_BASE_URL must use HTTPS');
    this.baseUrl = this.baseUrl.replace(/\/$/, '');
  }

  private async withState<T>(
    session: GovtoolSession,
    operation: (state: State, manager: EntityManager) => Promise<T>,
    persist = true,
  ): Promise<T> {
    if (
      !session.govtoolSessionId ||
      !/^[a-f0-9-]{36}$/i.test(session.govtoolSessionId) ||
      !session.stakeKey ||
      !(Date.parse(session.expiresAt) > Date.now())
    )
      throw new UnauthorizedException({
        code: 'session_renewal_required',
        message: 'Sign in to 1694.io again',
      });
    let failure: unknown;
    const result = await this.db.transaction(async (manager) => {
      await manager.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1, 360))',
        [session.govtoolSessionId],
      );
      if (!(Date.parse(session.expiresAt) > Date.now()))
        throw new UnauthorizedException('Session expired');
      if (persist)
        await manager.query(
          `DELETE FROM govtool_session WHERE id IN (SELECT id FROM govtool_session WHERE expires_at <= clock_timestamp() LIMIT 100 FOR UPDATE SKIP LOCKED)`,
        );
      const rows: { encrypted_state: string }[] = await manager.query(
        'SELECT encrypted_state FROM govtool_session WHERE id=$1 AND expires_at > clock_timestamp()',
        [session.govtoolSessionId],
      );
      let state: State;
      try {
        state = rows.length
          ? openGovtool<State>(
              this.key,
              session.govtoolSessionId,
              rows[0].encrypted_state,
            )
          : { stakeKey: session.stakeKey, staySignedIn: false };
      } catch {
        throw new ServiceUnavailableException('GovTool sign-in is unavailable');
      }
      if (state.stakeKey !== session.stakeKey)
        throw new ForbiddenException('GovTool session mismatch');
      const loaded = JSON.stringify(state);
      let value: T | undefined;
      try {
        value = await operation(state, manager);
      } catch (error) {
        failure = error;
      }
      if (persist && JSON.stringify(state) !== loaded)
        await manager.query(
          `INSERT INTO govtool_session(id,expires_at,encrypted_state) VALUES($1,$2,$3) ON CONFLICT(id) DO UPDATE SET encrypted_state=EXCLUDED.encrypted_state`,
          [
            session.govtoolSessionId,
            session.expiresAt,
            sealGovtool(this.key, session.govtoolSessionId, state),
          ],
        );
      return value;
    });
    if (failure) throw failure;
    return result;
  }
  private requireActive(state: State) {
    if (state.revoked) throw new UnauthorizedException('Session ended');
  }
  private statusOf(state: State): GovtoolStatus {
    return {
      authenticated: !!state.credentials && !state.revoked,
      staySignedIn: state.staySignedIn,
      user: { govtool_username: state.username ?? null },
    };
  }
  private async upstream(
    method: 'get' | 'post' | 'put',
    path: string,
    body?: unknown,
    token?: string,
  ) {
    try {
      const result = await firstValueFrom(
        this.http.request({
          method,
          url: `${this.baseUrl}${path}`,
          data: body,
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          timeout: 10000,
          maxRedirects: 0,
          maxContentLength: 262144,
        }),
      );
      return result.data;
    } catch (error) {
      const status = (error as { response?: { status?: number } })?.response
        ?.status;
      if (status === 400 || status === 401 || status === 403)
        throw new HttpException(
          { code: 'govtool_rejected', message: 'GovTool rejected the request' },
          status,
        );
      throw new BadGatewayException('GovTool is unavailable');
    }
  }
  private async checkProof(proof: Proof) {
    try {
      await verifyGovtoolProof(proof);
    } catch {
      throw new ForbiddenException('GovTool proof does not match the session');
    }
  }
  private parseCredentials(
    data: unknown,
    state: State,
    drepId: string | null,
  ): Credentials {
    try {
      const tokens = data as { jwt: string; refreshToken: string };
      if (
        typeof tokens.jwt !== 'string' ||
        typeof tokens.refreshToken !== 'string' ||
        !tokens.refreshToken ||
        tokens.jwt.length > 32768 ||
        tokens.refreshToken.length > 32768
      )
        throw new Error();
      const claims = JSON.parse(
        Buffer.from(tokens.jwt.split('.')[1], 'base64url').toString(),
      ) as { exp: number; stakeKey: string; dRepID?: string };
      if (
        !Number.isFinite(claims.exp) ||
        claims.exp * 1000 <= Date.now() ||
        govtoolStakeIdentity(claims.stakeKey) !== state.stakeKey ||
        (claims.dRepID ? govtoolDrepIdentity(claims.dRepID) : null) !== drepId
      )
        throw new Error();
      return {
        jwt: tokens.jwt,
        refreshToken: tokens.refreshToken,
        expiresAt: claims.exp * 1000,
        stakeKey: govtoolStakeIdentity(claims.stakeKey),
        drepId,
      };
    } catch {
      throw new ForbiddenException(
        'GovTool identity does not match the session',
      );
    }
  }
  private async fresh(state: State): Promise<Credentials> {
    this.requireActive(state);
    if (!state.credentials)
      throw new UnauthorizedException({
        code: 'govtool_sign_in_needed',
        message: 'Sign in to GovTool',
      });
    if (state.credentials.expiresAt - Date.now() <= 300000) {
      try {
        const data = await this.upstream('post', '/token/refresh', {
          jwt: state.credentials.jwt,
          refreshToken: state.credentials.refreshToken,
        });
        state.credentials = this.parseCredentials(
          data,
          state,
          state.credentials.drepId,
        );
      } catch (error) {
        // A GovTool outage keeps the sign-in; a rejected or mismatched refresh ends it.
        if (!(error instanceof BadGatewayException)) {
          delete state.credentials;
          delete state.drepProof;
        }
        throw error;
      }
    }
    return state.credentials;
  }
  async challenge(session: GovtoolSession, identifier: string) {
    return this.withState(session, async (state) => {
      this.requireActive(state);
      let isStake = false;
      try {
        isStake = govtoolStakeIdentity(identifier) === state.stakeKey;
      } catch {
        /* The other supported identifier is a key DRep. */
      }
      if (!isStake) {
        try {
          govtoolDrepIdentity(identifier);
        } catch {
          throw new ForbiddenException(
            'GovTool identity does not match the session',
          );
        }
        await this.fresh(state);
      }
      const data = await this.upstream(
        'get',
        `/auth/challenge?identifier=${encodeURIComponent(identifier)}`,
      );
      if (
        typeof data?.message !== 'string' ||
        !data.message ||
        data.message.length > 8192
      )
        throw new BadGatewayException('Invalid GovTool challenge');
      state.challenge = {
        identifier,
        message: data.message,
        expiresAt: Date.now() + 300000,
      };
      return { message: data.message };
    });
  }
  async login(session: GovtoolSession, input: GovtoolLogin) {
    return this.withState(session, async (state) => {
      this.requireActive(state);
      const challenge = state.challenge;
      delete state.challenge;
      if (
        !challenge ||
        challenge.identifier !== input.identifier ||
        challenge.expiresAt <= Date.now() ||
        challenge.message !== input.signedMessage.expectedSignedMessage
      )
        throw new BadRequestException('A fresh GovTool challenge is required');
      let canonical: string;
      let drepId: string | null = null;
      try {
        canonical = govtoolStakeIdentity(input.identifier);
      } catch {
        try {
          drepId = govtoolDrepIdentity(input.identifier);
          canonical = drepId;
        } catch {
          throw new ForbiddenException('Invalid GovTool identity');
        }
      }
      if (!drepId && canonical !== state.stakeKey)
        throw new ForbiddenException(
          'GovTool identity does not match the session',
        );
      const proof = {
        identifier: canonical,
        key: input.signedMessage.key,
        signature: input.signedMessage.signature,
        message: challenge.message,
      };
      await this.checkProof(proof);
      if (drepId) await this.fresh(state);
      const data = await this.upstream('post', '/auth/local', {
        ...input,
        ...(drepId && { jwt: state.credentials.jwt }),
      });
      state.credentials = this.parseCredentials(data, state, drepId);
      state.username =
        typeof data?.user?.govtool_username === 'string'
          ? data.user.govtool_username
          : (state.username ?? null);
      if (drepId) state.drepProof = proof;
      else delete state.drepProof;
      return this.statusOf(state);
    });
  }
  async status(session: GovtoolSession, refresh = false) {
    return this.withState(session, async (state) => {
      this.requireActive(state);
      if (refresh || state.credentials) await this.fresh(state);
      return this.statusOf(state);
    });
  }
  async consent(session: GovtoolSession, staySignedIn: boolean) {
    return this.withState(session, async (state) => {
      await this.fresh(state);
      state.staySignedIn = staySignedIn;
      return this.statusOf(state);
    });
  }
  async username(session: GovtoolSession, govtoolUsername: string) {
    return this.withState(session, async (state) => {
      const credentials = await this.fresh(state);
      await this.upstream(
        'put',
        '/users/edit',
        { govtoolUsername },
        credentials.jwt,
      );
      state.username = govtoolUsername;
      return this.statusOf(state);
    });
  }
  async discard(session: GovtoolSession, revoke = false) {
    return this.withState(session, async (state) => {
      delete state.credentials;
      delete state.drepProof;
      delete state.challenge;
      state.staySignedIn = false;
      if (revoke) state.revoked = true;
      return this.statusOf(state);
    });
  }
  async revokeRequest(request: Request) {
    const token = sessionCookieExtractor(request);
    if (!token) return;
    let payload: { jti?: string; stakeKey: string; exp: number };
    try {
      payload = await this.jwt.verifyAsync(token);
    } catch {
      return;
    }
    if (payload.jti)
      await this.discard(
        {
          stakeKey: payload.stakeKey,
          expiresAt: new Date(payload.exp * 1000).toISOString(),
          govtoolSessionId: payload.jti,
        },
        true,
      );
  }
  /** A fresh, uncached gateway read: the Owner test must not pass on a stale registration. */
  private async activeKeyDRep(drepId: string): Promise<boolean> {
    const id = snapshotDrepAlias(drepId);
    let detail: unknown;
    try {
      detail = await this.chain.readGatewayDrepProfile(
        id,
        'detail',
        AbortSignal.timeout(3_000),
      );
    } catch (error) {
      const status =
        error instanceof GatewayGovernanceUnavailable
          ? error.status
          : (error as { response?: { status?: unknown } } | null)?.response
              ?.status;
      if (status === 404) return false;
      throw new ServiceUnavailableException(
        'DRep registration could not be read',
      );
    }
    const parsed = registrationDetail.safeParse(detail);
    if (!parsed.success || snapshotDrepAlias(parsed.data.drep_id) !== id)
      throw new ServiceUnavailableException(
        'DRep registration could not be read',
      );
    const { active, retired, has_script } = parsed.data;
    return active && !retired && !has_script;
  }

  async resolve(identity: GovtoolSession | Signature, refresh = true) {
    const session = identity as GovtoolSession;
    return this.withState(
      session,
      async (state) => {
        this.requireActive(state);
        if (!state.credentials) return { ownedDrepId: null, govTool: null };
        let ownedDrepId: string | null = null;
        if (state.drepProof) {
          // Re-run the Owner test from the independent key proof; a claim flag is not authority.
          await this.checkProof(state.drepProof);
          ownedDrepId = canonicalClaimDrep(state.drepProof.identifier);
          if (!(await this.activeKeyDRep(ownedDrepId)))
            throw new ForbiddenException(
              'The session no longer has an active Owner DRep',
            );
        }
        const credentials = state.credentials;
        if (
          credentials.stakeKey !== session.stakeKey ||
          credentials.drepId !== ownedDrepId
        )
          throw new ForbiddenException('GovTool identity mismatch');
        const current = refresh ? await this.fresh(state) : state.credentials;
        return {
          ownedDrepId,
          govTool: {
            stakeKey: session.stakeKey,
            drepId: ownedDrepId,
            accessToken: current.jwt,
            expiresAt: new Date(current.expiresAt),
          },
        };
      },
      refresh,
    );
  }
}
