import { siteOrigin } from '../common/site-origin';
import {
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager } from 'typeorm';
import { CardanoSignerService } from '../auth/cardano-signer.service';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { gatewayDrepNames } from '../drep/gateway-drep-names';
import type {
  BoundChallenge,
  ProofBinding,
} from '../auth/bound-challenge.contract';
import { ownedProfileIds } from '../common/profile-owner';
import { replaceDonorName } from '../treasury/donation-donor-names.store';
import type {
  DonorNameSource,
  LiveDonorName,
} from '../treasury/donation-donor-names.contract';
import type { TreasuryNetwork } from '../treasury/treasury-history.types';
import type {
  DonorChallengeContext,
  DonorChallengeInput,
  DonorNameChoice,
  DonorProofInput,
  DonorSession,
  MyDonation,
} from './donor-names.contract';
import { donorProfileHref } from '../analytics/treasury-donor-wallets';
import { donorSourcesSql, myDonationsSql } from './donor-names.sql';

const fail = (code: string, status = 400): never => {
  throw new HttpException({ code, message: code }, status);
};
type SourceRow = {
  drepProfileId: number | null;
  entityId: string | null;
  id: string;
  name: string;
  slug: string | null;
};
const choice = (row: SourceRow): DonorNameChoice => ({
  source:
    row.drepProfileId !== null
      ? { drepProfileId: row.drepProfileId }
      : { entityId: row.entityId },
  id: row.id,
  name: row.name,
  href:
    row.drepProfileId !== null
      ? donorProfileHref('drep', row.id)
      : donorProfileHref('entity', row.slug ?? row.id),
});
const sameSource = (a: DonorNameSource, b: DonorNameSource) =>
  a.drepProfileId === b.drepProfileId && a.entityId === b.entityId;

export function donorNamingMessage(
  context: DonorChallengeContext,
  name: Omit<DonorNameChoice, 'href'>,
  challenge: Pick<
    BoundChallenge,
    'stakeAddress' | 'nonce' | 'issuedAt' | 'expiresAt'
  >,
): string {
  if (
    [name.name, name.id].some(
      (value) =>
        !value ||
        value.length > 1000 ||
        /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(value),
    )
  )
    return fail('invalid_name');
  return [
    '1694.io: control of a wallet that paid a treasury donation',
    `Site: ${siteOrigin(context.network)}`,
    `Network: Cardano ${context.network}`,
    `Name: ${name.name} (${name.id})`,
    ...context.donations.map((reference) => `Donation: ${reference}`),
    `Stake address: ${challenge.stakeAddress}`,
    `Nonce: ${challenge.nonce}`,
    `Issued: ${challenge.issuedAt}`,
    `Expires: ${challenge.expiresAt}`,
    'Sign this only on 1694.io.',
  ].join('\n');
}

@Injectable()
export class DonorNamesService {
  private readonly logger = new Logger(DonorNamesService.name);
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly config: ConfigService,
    private readonly signer: CardanoSignerService,
    private readonly chain: BlockfrostService,
  ) {}

  /** A DRep profile is named from its on-chain metadata; its ID stands in when that cannot be read. */
  private async withDrepNames<T extends SourceRow>(rows: T[]): Promise<T[]> {
    const ids = rows.flatMap((r) =>
      r.drepProfileId !== null && r.id ? [r.id] : [],
    );
    if (!ids.length) return rows;
    const names = await gatewayDrepNames(this.chain, ids);
    return rows.map((r) =>
      r.drepProfileId !== null && r.id
        ? { ...r, name: names.get(r.id) ?? r.id }
        : r,
    );
  }

  private network(): TreasuryNetwork {
    const network = this.config.get<string>('CARDANO_NETWORK');
    if (network !== 'mainnet' && network !== 'preview')
      return fail('service_unavailable', 503);
    return network;
  }
  private binding(session: DonorSession): ProofBinding {
    if (!session.stakeKey || !session.sessionId)
      return fail('wrong_session', 401);
    return { purpose: 'donor_name', sessionId: session.sessionId };
  }

  async names(
    session: DonorSession,
    m: DataSource | EntityManager = this.db,
  ): Promise<DonorNameChoice[]> {
    this.binding(session);
    const ids = await ownedProfileIds(m, session.stakeKey);
    const rows = await m.query<SourceRow[]>(
      `${donorSourcesSql}
      SELECT s.drep_profile_id AS "drepProfileId",s.entity_id AS "entityId",s.id,s.name,e.slug
      FROM sources s LEFT JOIN entities e ON e.id=s.entity_id
      WHERE s.drep_profile_id=ANY($1::integer[]) OR EXISTS(SELECT 1 FROM entity_claims c
        WHERE c.entity_id=s.entity_id AND c.stake_key=$2 AND c.state='approved') ORDER BY s.name,s.id`,
      [ids, session.stakeKey],
    );
    return (await this.withDrepNames(rows)).map(choice);
  }

  async mine(session: DonorSession): Promise<MyDonation[]> {
    this.binding(session);
    const rows = await this.db
      .query<
        (SourceRow &
          Omit<MyDonation, 'state' | 'name' | 'provedAt'> & {
            provedAt: Date | null;
            date: Date;
          })[]
      >(myDonationsSql, [this.network(), session.stakeKey])
      .then((rows) => this.withDrepNames(rows));
    const cutoff = new Date();
    cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 1);
    return rows.map((row) => {
      const provedAt = row.id ? row.provedAt : null;
      let state: MyDonation['state'] = 'no_name';
      if (provedAt)
        state = new Date(provedAt) < cutoff ? 'last_confirmed' : 'named';
      return {
        reference: row.reference,
        transaction: row.transaction,
        amount: row.amount,
        date: new Date(row.date).toISOString(),
        epoch: row.epoch,
        otherWallets: row.otherWallets,
        state,
        name: row.id ? choice(row) : null,
        method: provedAt ? row.method : null,
        provedAt: provedAt ? new Date(provedAt).toISOString() : null,
      };
    });
  }

  private async payer(
    m: DataSource | EntityManager,
    context: DonorChallengeContext,
    stakeKey: string,
    lock = false,
  ) {
    const rows = await m.query<
      {
        reference: string;
        paying_addresses: { stake_address: string | null }[];
      }[]
    >(
      `SELECT reference,paying_addresses FROM treasury_movements
      WHERE network=$1 AND kind='donation' AND reference=ANY($2::text[]) ORDER BY reference${lock ? ' FOR UPDATE' : ''}`,
      [context.network, context.donations],
    );
    if (
      rows.length !== context.donations.length ||
      new Set(rows.map((r) => r.reference)).size !== rows.length ||
      rows.some(
        (row) =>
          !row.paying_addresses.some((a) => a.stake_address === stakeKey),
      )
    )
      return fail('wallet_did_not_pay', 403);
  }

  async challenge(session: DonorSession, input: DonorChallengeInput) {
    const binding = this.binding(session);
    const context: DonorChallengeContext = {
      ...input,
      network: this.network(),
    };
    const issued = await this.signer.createBoundChallenge({
      ...binding,
      stakeAddress: session.stakeKey,
      context,
      message: async (c) => {
        const name = (await this.names(session)).find((candidate) =>
          sameSource(candidate.source, input.source),
        );
        if (!name) return fail('name_not_allowed', 403);
        await this.payer(this.db, context, session.stakeKey);
        if (c.networkId !== (context.network === 'mainnet' ? 1 : 0))
          return fail('wrong_network');
        return donorNamingMessage(context, name, c);
      },
    });
    const replacements = (await this.mine(session)).filter(
      (row) => input.donations.includes(row.reference) && row.name,
    );
    // The session binding and opaque storage context are never sent back to clients.
    return {
      challengeId: issued.challengeId,
      stakeAddress: issued.stakeAddress,
      networkId: issued.networkId,
      message: Buffer.from(issued.dataHex, 'hex').toString('utf8'),
      dataHex: issued.dataHex,
      issuedAt: issued.issuedAt,
      expiresAt: issued.expiresAt,
      replacements,
    };
  }

  async name(session: DonorSession, input: DonorProofInput) {
    const binding = this.binding(session);
    const challenge =
      await this.signer.getBoundChallenge<DonorChallengeContext>(
        input.challengeId,
        binding,
      );
    const context = challenge.context;
    if (challenge.stakeAddress !== session.stakeKey)
      return fail('another_address_signed', 401);
    if (context.network !== this.network()) return fail('wrong_network');
    const result = await this.db.transaction(async (m) => {
      await this.payer(m, context, session.stakeKey, true);
      // Hold an approved entity claim through commit; losing this account's claim must fail even if another manager remains.
      if (context.source.entityId !== undefined) {
        // Match claim review's entity-before-claim lock order to avoid deadlocks.
        await m.query('SELECT id FROM entities WHERE id=$1 FOR UPDATE', [
          context.source.entityId,
        ]);
        const claims = await m.query<unknown[]>(
          `SELECT id FROM entity_claims WHERE entity_id=$1 AND stake_key=$2 AND state='approved' FOR SHARE`,
          [context.source.entityId, session.stakeKey],
        );
        if (!claims.length) return fail('name_not_allowed', 403);
      } else {
        await m.query('SELECT id FROM drep WHERE id=$1 FOR UPDATE', [
          context.source.drepProfileId,
        ]);
      }
      if (
        !(await this.names(session, m)).some((candidate) =>
          sameSource(candidate.source, context.source),
        )
      )
        return fail('name_not_allowed', 403);
      await this.signer.verifyAndConsume(
        { ...input, stakeKey: session.stakeKey },
        binding,
      );
      const provedAt = new Date();
      const replaced = await m.query<{ reference: string }[]>(
        `SELECT reference FROM donation_donor_names WHERE network=$1 AND reference=ANY($2::text[]) AND stake_address=$3 AND removed_at IS NULL`,
        [context.network, context.donations, session.stakeKey],
      );
      const named: LiveDonorName[] = [];
      for (const reference of [...context.donations].sort()) {
        named.push(
          await replaceDonorName(m, {
            network: context.network,
            reference,
            stakeAddress: session.stakeKey,
            source: context.source,
            method: input.method,
            provedAt,
            challengeId: input.challengeId,
          }),
        );
      }
      return { named, replaced: replaced.map((r) => r.reference) };
    });
    this.logger.log(
      JSON.stringify({
        action: 'donor_names_proved',
        session: session.sessionId,
        challengeId: input.challengeId,
        donations: context.donations,
        replacements: result.replaced,
      }),
    );
    return {
      donations: result.named.map((row) => row.reference),
      provedAt: result.named[0].provedAt,
    };
  }

  async remove(session: DonorSession, reference: string): Promise<void> {
    this.binding(session);
    const network = this.network();
    const rows = await this.db.transaction(async (m) => {
      // A replacement may commit a new row while an UPDATE waits on the old one.
      // Serialize on its parent first, then take a fresh snapshot of the live slot.
      await m.query(
        `SELECT reference FROM treasury_movements
        WHERE network=$1 AND reference=$2 AND kind='donation' ORDER BY epoch FOR UPDATE`,
        [network, reference],
      );
      return m.query<{ challengeId: string }[]>(
        `WITH removed AS (UPDATE donation_donor_names SET removed_at=clock_timestamp(),removal_reason='removed_by_holder'
        WHERE network=$1 AND reference=$2 AND stake_address=$3 AND removed_at IS NULL RETURNING challenge_id)
        SELECT challenge_id AS "challengeId" FROM removed`,
        [network, reference, session.stakeKey],
      );
    });
    if (!rows.length) throw new NotFoundException();
    this.logger.log(
      JSON.stringify({
        action: 'donor_name_removed',
        session: session.sessionId,
        challengeId: rows[0].challengeId,
        reference,
      }),
    );
  }
}
