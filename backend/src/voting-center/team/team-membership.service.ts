import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { resolveCommitteeTeam } from './committee-team-chain';
import { persistCommitteeReconciliation } from './committee-team.store';
import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  HttpException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, type EntityManager } from 'typeorm';
import { BlockfrostService } from '../../blockfrost/blockfrost.service';
import { loginDomain } from '../../auth/login-domain';
import { resolveDrepTeam, type DrepTeamChain } from './drep-team-chain';
import type { TeamIdentity } from './team-storage.contract';
import type {
  SignerIdentity,
  TeamInvitation,
  TeamProof,
  TeamSession,
} from './team-membership.contract';
import {
  resolveSignerIdentifier,
  teamStakeAddress,
  verifyTeamSignerProof,
} from './team-signer-proof';

const scope = 'network = $1 AND credential = $2 AND role = $3';
const chainTtl = 60_000;
const chainCacheLimit = 500;
const tenMinutes = 600_000;
const invitationHours = 14 * 24;
type Challenge = {
  kind: SignerIdentity['kind'];
  identifier: string;
  message: string;
  expires_at: Date;
};

@Injectable()
export class TeamMembershipService {
  private readonly drepCache = new Map<
    string,
    { expires: number; value: Promise<DrepTeamChain> }
  >();

  constructor(
    private readonly db: DataSource,
    private readonly chain: BlockfrostService,
    private readonly config: ConfigService,
  ) {}

  private network(): { network: TeamIdentity['network']; networkId: 0 | 1 } {
    const network = this.config.get<string>('CARDANO_NETWORK');
    if (network !== 'mainnet' && network !== 'preprod' && network !== 'preview')
      throw new ServiceUnavailableException('Team network not configured');
    const networkId = network === 'mainnet' ? 1 : 0;
    return { network, networkId };
  }

  private stake(value: string) {
    try {
      return teamStakeAddress(value, this.network().networkId);
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      throw new BadRequestException(
        'Expected a key stake address on this network',
      );
    }
  }

  /** Every team route needs the registration and script, and the gateway
   * quota is shared, so resolutions (and not-found answers) are reused for a
   * minute. Gateway failures are not cached. */
  private resolveRead(credential: string) {
    const now = Date.now();
    const cached = this.drepCache.get(credential);
    if (cached && cached.expires > now) return cached.value;
    if (this.drepCache.size >= chainCacheLimit) {
      for (const [key, entry] of this.drepCache)
        if (entry.expires <= now) this.drepCache.delete(key);
      const [oldest] = this.drepCache.keys();
      if (this.drepCache.size >= chainCacheLimit && oldest !== undefined)
        this.drepCache.delete(oldest);
    }
    const value = resolveDrepTeam(this.chain, credential);
    this.drepCache.set(credential, { expires: now + chainTtl, value });
    value.catch((error: unknown) => {
      if (
        !(error instanceof HttpException && error.getStatus() < 500) &&
        this.drepCache.get(credential)?.value === value
      )
        this.drepCache.delete(credential);
    });
    return value;
  }

  async context(credential: string, session: TeamSession, write: boolean) {
    const { network, networkId } = this.network();
    const subject = this.stake(session.stakeKey);
    const role = credential.startsWith('cc_cold')
      ? ('committee' as const)
      : ('drep' as const);
    const resolve = async () => {
      if (role === 'committee')
        return resolveCommitteeTeam(this.chain, credential, network);
      const drep = await resolveDrepTeam(this.chain, credential);
      return { ...drep, voterCredential: drep.credential, reason: null };
    };
    const initial =
      role === 'drep' && !write
        ? {
            ...(await this.resolveRead(credential)),
            voterCredential: credential,
            reason: null,
          }
        : await resolve();
    const team = { network, role, credential: initial.credential };
    const refresh = async (manager: EntityManager) => {
      await manager.query(
        `SELECT 1 FROM voting_center_team WHERE ${scope} FOR UPDATE`,
        [network, team.credential, role],
      );
      const current = await resolve();
      if (role === 'committee') {
        await persistCommitteeReconciliation(manager, team, {
          network,
          coldCredential: team.credential,
          hotCredential: current.voterCredential,
          signerKeyHashes:
            current.kind === 'plutus' ? [] : current.signerKeyHashes,
          status: current.retired
            ? {
                state: 'read-only',
                reason: current.reason,
                since: new Date().toISOString(),
              }
            : { state: 'active' },
        });
      }
      return current;
    };
    const drep =
      role === 'committee' ? await this.db.transaction(refresh) : initial;
    if (write && drep.retired)
      throw new ForbiddenException('This team cannot vote');
    const authorize = async (manager: EntityManager) => {
      const current = await refresh(manager);
      if (current.retired)
        throw new ForbiddenException('This team cannot vote');
      if (current.kind !== 'native')
        throw new ForbiddenException('Native script team required');
      return {
        script: current.script,
        scriptHash: C.NativeScript.from_hex(current.script).hash().to_hex(),
        voterRole: role,
      };
    };
    return {
      team,
      keys: [network, team.credential, role],
      subject,
      drep,
      networkId,
      authorize,
      refresh,
    };
  }

  async read(credential: string, session: TeamSession) {
    const { team, keys, subject } = await this.context(
      credential,
      session,
      false,
    );
    const [row] = await this.db.query<
      {
        hot_credential: string | null;
        read_only_reason: string | null;
        read_only_since: Date | null;
        roles: string[];
      }[]
    >(
      `SELECT t.hot_credential,t.read_only_reason,t.read_only_since,m.roles FROM voting_center_team t JOIN voting_center_team_member m USING(network,role,credential) WHERE t.network=$1 AND t.credential=$2 AND t.role=$3 AND m.subject=$4`,
      [...keys, subject],
    );
    if (!row) throw new NotFoundException('Team not found');
    return {
      team,
      hotCredential: row.hot_credential,
      roles: row.roles,
      readOnly: row.read_only_reason
        ? { reason: row.read_only_reason, since: row.read_only_since }
        : null,
    };
  }

  private async lock(manager: EntityManager, keys: string[]) {
    const [row] = await manager.query<{ approvals_required: number }[]>(
      `SELECT approvals_required FROM voting_center_team WHERE ${scope} FOR UPDATE`,
      keys,
    );
    if (!row) throw new NotFoundException('Team not found');
    return row;
  }

  private signerKeys(drep: { kind: string; signerKeyHashes?: string[] }) {
    if (drep.kind === 'plutus')
      throw new ForbiddenException('Plutus signer settings are not available');
    return drep.signerKeyHashes ?? [];
  }

  async challenge(
    credential: string,
    session: TeamSession,
    input: SignerIdentity,
  ) {
    const { team, keys, subject, drep, networkId } = await this.context(
      credential,
      session,
      true,
    );
    let signer: ReturnType<typeof resolveSignerIdentifier>;
    try {
      signer = resolveSignerIdentifier(input, networkId);
    } catch {
      throw new BadRequestException('Invalid signer identifier');
    }
    if (!this.signerKeys(drep).includes(signer.hash))
      throw new ForbiddenException('This key is not a current team signer');
    return this.db.transaction(async (manager) => {
      // Rate-limit by the authenticated stake key, not by the caller-supplied wallet key.
      await manager.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1, 598))',
        [subject],
      );
      await manager.query(
        `DELETE FROM voting_center_team_proof WHERE id IN (SELECT id FROM voting_center_team_proof WHERE expires_at <= clock_timestamp() LIMIT 100 FOR UPDATE SKIP LOCKED)`,
      );
      const params = [
        ...keys.slice(0, 2),
        subject,
        session.sessionId,
        input.kind,
        signer.identifier,
      ];
      const [existing] = await manager.query<(Challenge & { id: string })[]>(
        `SELECT id, message, expires_at FROM voting_center_team_proof WHERE network=$1 AND credential=$2 AND subject=$3 AND session_hash=$4 AND kind=$5 AND identifier=$6 AND expires_at > clock_timestamp()`,
        params,
      );
      if (existing)
        return {
          id: existing.id,
          dataHex: Buffer.from(existing.message).toString('hex'),
          expiresAt: existing.expires_at,
        };
      const [count] = await manager.query<{ n: number }[]>(
        `SELECT count(*)::int AS n FROM voting_center_team_proof WHERE subject=$1 AND expires_at > clock_timestamp()`,
        [subject],
      );
      if (count.n >= 5)
        throw new ConflictException('Too many active team proofs');
      const id = randomUUID();
      const expiresAt = new Date(Date.now() + tenMinutes);
      const message = JSON.stringify({
        purpose: 'Join a 1694.io Voting Center team as a signer',
        domain: loginDomain(this.config),
        ...team,
        subject,
        kind: input.kind,
        identifier: signer.identifier,
        id,
        expiresAt,
      });
      await manager.query(
        `INSERT INTO voting_center_team_proof (network, credential, subject, session_hash, kind, identifier, id, message, expires_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
        ON CONFLICT (network, credential, subject, session_hash, kind, identifier) DO UPDATE SET id=EXCLUDED.id, message=EXCLUDED.message, expires_at=EXCLUDED.expires_at`,
        [...params, id, message, expiresAt],
      );
      return { id, dataHex: Buffer.from(message).toString('hex'), expiresAt };
    });
  }

  async join(credential: string, session: TeamSession, proof: TeamProof) {
    const { keys, subject, drep, networkId, refresh } = await this.context(
      credential,
      session,
      true,
    );
    const allowed = this.signerKeys(drep);
    const params = [...keys.slice(0, 2), subject, session.sessionId, proof.id];
    return this.db.transaction(async (manager) => {
      const [challenge] = await manager.query<Challenge[]>(
        `SELECT kind, identifier, message FROM voting_center_team_proof WHERE network=$1 AND credential=$2 AND subject=$3 AND session_hash=$4 AND id=$5 AND expires_at > clock_timestamp() FOR UPDATE`,
        params,
      );
      if (!challenge)
        throw new UnauthorizedException(
          'Team proof expired or not issued to this session',
        );
      let hash: string;
      try {
        hash = await verifyTeamSignerProof(
          challenge,
          proof,
          challenge.message,
          networkId,
        );
      } catch {
        throw new ForbiddenException('Invalid team signer proof');
      }
      if (!allowed.includes(hash))
        throw new ForbiddenException('This key is not a current team signer');
      await manager.query(
        `INSERT INTO voting_center_team (network, role, credential) VALUES ($1,$3,$2) ON CONFLICT DO NOTHING`,
        keys,
      );
      await this.lock(manager, keys);
      const current = await refresh(manager);
      if (current.retired || !this.signerKeys(current).includes(hash))
        throw new ForbiddenException('Signer eligibility changed');
      const [existing] = await manager.query<{ subject: string }[]>(
        `SELECT subject FROM voting_center_team_signer WHERE ${scope} AND key_hash=$4`,
        [...keys, hash],
      );
      if (existing && existing.subject !== subject)
        throw new ConflictException(
          'This signer key already belongs to a team member',
        );
      await manager.query(
        `INSERT INTO voting_center_team_member (network, role, credential, subject, roles) VALUES ($1,$3,$2,$4,ARRAY['signer'])
        ON CONFLICT (network, role, credential, subject) DO UPDATE SET roles=ARRAY(SELECT DISTINCT unnest(voting_center_team_member.roles || EXCLUDED.roles))`,
        [...keys, subject],
      );
      await manager.query(
        `INSERT INTO voting_center_team_signer (network, role, credential, subject, key_hash) VALUES ($1,$3,$2,$4,$5) ON CONFLICT DO NOTHING`,
        [...keys, subject, hash],
      );
      await manager.query(`DELETE FROM voting_center_team_proof WHERE id=$1`, [
        proof.id,
      ]);
      return { credential: drep.credential, keyHash: hash };
    });
  }

  async invite(
    credential: string,
    session: TeamSession,
    input: TeamInvitation,
  ) {
    const { keys, subject, refresh } = await this.context(
      credential,
      session,
      true,
    );
    const invitee = this.stake(input.stakeAddress);
    return this.db.transaction(async (manager) => {
      await this.lock(manager, keys);
      const current = await refresh(manager);
      if (current.retired)
        throw new ForbiddenException('This team cannot vote');
      const allowed = this.signerKeys(current);
      const [signer] = await manager.query<unknown[]>(
        `SELECT 1 FROM voting_center_team_signer WHERE ${scope} AND subject=$4 AND key_hash=ANY($5::text[])`,
        [...keys, subject, allowed],
      );
      if (!signer)
        throw new ForbiddenException('Only a current signer can invite');
      // A new invitation replaces the invitee's pending one; expired ones go.
      await manager.query(
        `DELETE FROM voting_center_team_invitation WHERE ${scope} AND accepted_at IS NULL AND (subject=$4 OR expires_at <= clock_timestamp())`,
        [...keys, invitee],
      );
      const id = randomUUID();
      const [invitation] = await manager.query<{ expires_at: Date }[]>(
        `INSERT INTO voting_center_team_invitation (id, network, role, credential, subject, roles, invited_by, expires_at)
        VALUES ($6,$1,$3,$2,$4,$5,$7,clock_timestamp() + make_interval(hours => $8)) RETURNING expires_at`,
        [
          ...keys,
          invitee,
          [...new Set(input.roles)],
          id,
          subject,
          invitationHours,
        ],
      );
      return { id, expiresAt: invitation.expires_at };
    });
  }

  async accept(credential: string, session: TeamSession, invitationId: string) {
    const { keys, subject, refresh } = await this.context(
      credential,
      session,
      true,
    );
    return this.db.transaction(async (manager) => {
      await this.lock(manager, keys);
      const current = await refresh(manager);
      if (current.retired)
        throw new ForbiddenException('This team cannot vote');
      const allowed = this.signerKeys(current);
      const args = [...keys, subject, invitationId, allowed];
      const [row] = await manager.query<{ roles: string[] }[]>(
        `SELECT roles FROM voting_center_team_invitation i WHERE i.network=$1 AND i.role=$3 AND i.credential=$2 AND i.subject=$4 AND i.id=$5
        AND i.accepted_at IS NULL AND i.expires_at > clock_timestamp()
        AND EXISTS(SELECT 1 FROM voting_center_team_signer WHERE ${scope} AND subject=i.invited_by AND key_hash=ANY($6::text[]))`,
        args,
      );
      if (!row)
        throw new GoneException(
          'Invitation is no longer valid for this wallet',
        );
      await manager.query(
        `INSERT INTO voting_center_team_member (network, role, credential, subject, roles) VALUES ($1,$3,$2,$4,$5)
        ON CONFLICT (network, role, credential, subject) DO UPDATE SET roles=ARRAY(SELECT DISTINCT unnest(voting_center_team_member.roles || EXCLUDED.roles))`,
        [...keys, subject, row.roles],
      );
      await manager.query(
        `UPDATE voting_center_team_invitation SET accepted_at=clock_timestamp() WHERE id=$1`,
        [invitationId],
      );
      return { credential: keys[1] };
    });
  }
}
