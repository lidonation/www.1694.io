import { EntityMessages } from '../entity-messages/entity-messages';
import { siteOrigin } from '../common/site-origin';
import { ENTITY_NAME_SQL } from '../entity-registry/entities.sql';
import {
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { randomBytes, randomUUID } from 'node:crypto';
import { DataSource, type EntityManager } from 'typeorm';
import { CardanoSignerService } from '../auth/cardano-signer.service';
import type {
  BoundChallenge,
  ProofBinding,
} from '../auth/bound-challenge.contract';
import { EntityRecordsRepository } from '../entity-registry/entity-records.repository';
import type { Reviewer } from '../entity-review/entity-review.contract';
import { canonicalActionId } from '../proposals/proposal-votes.service';
import {
  TRANSACTION_CHALLENGE_DAYS,
  TRANSACTION_COST,
  routeFor,
  transactionConfirmations,
  walletLinkChanges,
  type LinkMethod,
  type ManagedWalletLink,
  type ProofFailure,
  type ReturnAddressKind,
  type WalletLinkActionOption,
  type WalletLinkChallenge,
  type WalletLinkChallengeInput,
  type WalletLinkContext,
  type WalletLinkEndInput,
  type WalletLinkProofInput,
  type WalletLinkSession,
  type WalletLinkMetadata,
  type WalletLinkTransactionChallenge,
  type WalletLinkTransactionCost,
  type WalletLinkTransactionProgress,
} from './entity-wallet-links.contract';
import { MANAGED_LINKS_SQL, TIED_ACTIONS_SQL } from './entity-wallet-links.sql';
import { upsertLiveLink } from './entity-wallet-links.writes';
import {
  actionSummary,
  iso,
  readActionDisplay,
  readActionDisplayOrUnknown,
  type ActionDisplay,
} from './entity-wallet-links.public';
import { GatewayActions } from '../governance/gateway-actions';
import { WalletLinkChain } from './wallet-link-chain';

type Db = Pick<EntityManager, 'query'>;
type Entity = { id: string; name: string };
type Tied = {
  ref: string;
  stakeAddress: string;
  title: string | null;
  sharedWithActions: number | null;
};
type LinkRow = {
  id: string;
  ref: string;
  stakeAddress: string;
  method: LinkMethod | null;
  provedAt: Date | null;
  old: boolean | null;
};
type ManagedRow = LinkRow & {
  kind: ReturnAddressKind;
  state: string;
  issuedAt: Date | null;
  expiresAt: Date | null;
  failure: ProofFailure | null;
  endedAt: Date | null;
  reason: string | null;
  route: 'signed_message' | 'transaction' | null;
  nonce: string | null;
  txHash: string | null;
  blockHeight: string | null;
  blockTime: Date | null;
  depth: number | null;
  attemptState: string | null;
};

const CHAIN_READS = 6;
const PROOF_FAILURES = new Set<string>([
  'another_address_signed',
  'challenge_expired',
  'challenge_used',
]);
/** Open transaction challenges one entity may hold at once; each is scanned for on chain. */
const OPEN_TRANSACTION_CHALLENGES = 5;
const fail = (code: string, status = 400): never => {
  throw new HttpException({ code, message: code }, status);
};
/** The wallet shows times to the second, as spec 17 section 8.3 prints them. */
const second = (value: string) => value.replace(/\.\d{3}Z$/, 'Z');

/** Exact English text of spec 17 section 8.3; signed and compared byte for byte. */
export function walletLinkMessage(
  context: WalletLinkContext & { entityName: string },
  challenge: Pick<
    BoundChallenge,
    'stakeAddress' | 'nonce' | 'issuedAt' | 'expiresAt'
  >,
): string {
  if (
    [context.entityName, context.entityId].some(
      (value) =>
        !value ||
        value.length > 1000 ||
        /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(value),
    )
  )
    return fail('invalid_name');
  return [
    '1694.io: control of a stake address',
    `Site: ${siteOrigin(context.network)}`,
    `Network: Cardano ${context.network}`,
    `Entity: ${context.entityName} (${context.entityId})`,
    `Governance action: ${canonicalActionId(context.action)}`,
    `Stake address: ${challenge.stakeAddress}`,
    `Nonce: ${challenge.nonce}`,
    `Issued: ${second(challenge.issuedAt)}`,
    `Expires: ${second(challenge.expiresAt)}`,
    'Sign this only on 1694.io.',
  ].join('\n');
}

/** The metadata of spec 17 section 8.4: the action as hash and index, as no string exceeds 64 bytes. */
export function linkMetadata(
  entityId: string,
  action: string,
  nonce: string,
): WalletLinkMetadata {
  const [hash, index] = action.split('#');
  if (
    Buffer.byteLength(entityId, 'utf8') > 64 ||
    !/^[a-f0-9]{64}$/.test(hash) ||
    !/^[a-f0-9]{32}$/.test(nonce)
  )
    return fail('invalid_challenge');
  return { '1694': { entity: entityId, action: [hash, Number(index)], nonce } };
}

@Injectable()
export class EntityWalletLinksService {
  private readonly logger = new Logger(EntityWalletLinksService.name);
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly config: ConfigService,
    private readonly signer: CardanoSignerService,
    private readonly chain: WalletLinkChain,
    private readonly gateway: GatewayActions,
  ) {}

  private network(): WalletLinkContext['network'] {
    const network = this.config.get<string>('CARDANO_NETWORK');
    if (network !== 'mainnet' && network !== 'preview')
      return fail('service_unavailable', 503);
    return network;
  }
  private networkId() {
    return this.network() === 'mainnet' ? 1 : 0;
  }
  /** Null on a network whose depth is not set: the transaction route is then not offered. */
  private confirmations() {
    return transactionConfirmations(
      this.network(),
      this.config.get<string>('WALLET_LINK_MAINNET_CONFIRMATIONS'),
    );
  }
  private binding(session: WalletLinkSession): ProofBinding {
    if (!session.stakeKey || !session.sessionId)
      return fail('wrong_session', 401);
    return { purpose: 'entity_wallet_link', sessionId: session.sessionId };
  }

  /** Only an approved claimant of this entity; anyone else gets the same 404 as an unknown slug. */
  private async managed(
    m: Db,
    slug: string,
    stakeKey: string,
    lock = false,
  ): Promise<Entity> {
    const [entity] = await m.query<Entity[]>(
      `SELECT e.id,${ENTITY_NAME_SQL} AS name
      FROM entities e WHERE e.id=entity_by_slug($1)`,
      [slug],
    );
    if (!entity) throw new NotFoundException();
    // Match claim review's entity-before-claim lock order to avoid deadlocks.
    if (lock)
      await m.query('SELECT id FROM entities WHERE id=$1 FOR UPDATE', [
        entity.id,
      ]);
    const claims = await m.query<unknown[]>(
      `SELECT id FROM entity_claims WHERE entity_id=$1 AND stake_key=$2 AND state='approved'${lock ? ' FOR SHARE' : ''}`,
      [entity.id, stakeKey],
    );
    if (!claims.length) throw new NotFoundException();
    return entity;
  }

  /**
   * Tied actions the ledger has with a return address; 503 when the gateway cannot say.
   * Pass `actions` read beforehand when `m` holds row locks, so no gateway call waits under them.
   */
  private async tied(
    m: Db,
    entityId: string,
    ref: string | null = null,
    {
      anchors = true,
      actions,
    }: { anchors?: boolean; actions?: ActionDisplay } = {},
  ): Promise<Tied[]> {
    const rows = await m.query<{ ref: string }[]>(TIED_ACTIONS_SQL, [
      entityId,
      this.network(),
      ref,
    ]);
    actions ??= await readActionDisplay(
      this.gateway,
      rows.map((row) => row.ref),
      { anchors },
    );
    return rows.flatMap((row) => {
      const stakeAddress = actions.summary(row.ref)?.returnAddress;
      return stakeAddress
        ? [
            {
              ref: row.ref,
              stakeAddress,
              title: actions.title(row.ref),
              sharedWithActions: actions.shared(row.ref),
            },
          ]
        : [];
    });
  }

  async actions(
    session: WalletLinkSession,
    slug: string,
  ): Promise<WalletLinkActionOption[]> {
    this.binding(session);
    const entity = await this.managed(this.db, slug, session.stakeKey);
    const rows = await this.tied(this.db, entity.id);
    const networkId = this.networkId();
    // Many actions share one return address: read each address once, a few at a time.
    const addresses = [...new Set(rows.map((row) => row.stakeAddress))];
    const reads = new Map<
      string,
      [ReturnAddressKind | null, WalletLinkActionOption['rewardAccount']]
    >();
    for (let i = 0; i < addresses.length; i += CHAIN_READS) {
      await Promise.all(
        addresses.slice(i, i + CHAIN_READS).map(async (stakeAddress) => {
          const kind = await this.chain.kind(stakeAddress, networkId);
          reads.set(stakeAddress, [
            kind,
            kind ? await this.chain.rewardAccount(stakeAddress) : null,
          ]);
        }),
      );
    }
    // A return address of another network cannot be linked.
    return rows.flatMap((row) => {
      const [kind, rewardAccount] = reads.get(row.stakeAddress);
      return kind
        ? [
            {
              action: actionSummary(row),
              stakeAddress: row.stakeAddress,
              kind,
              route: routeFor(kind),
              rewardAccount,
              sharedWithActions: row.sharedWithActions,
            },
          ]
        : [];
    });
  }

  private async keyAction(
    entityId: string,
    ref: string,
    m: Db = this.db,
    actions?: ActionDisplay,
  ) {
    const [row] = await this.tied(m, entityId, ref, {
      anchors: false,
      actions,
    });
    if (!row) throw new NotFoundException();
    const kind = await this.chain.kind(row.stakeAddress, this.networkId());
    if (!kind) return fail('invalid_address');
    // Requirement 7: only a key address is ever offered a signed message, and only it is offered here.
    if (kind !== 'key') return fail('method_not_offered');
    return row;
  }

  async challenge(
    session: WalletLinkSession,
    slug: string,
    input: WalletLinkChallengeInput,
  ): Promise<WalletLinkChallenge> {
    const binding = this.binding(session);
    const network = this.network();
    // Resolve the address before issuance; eligibility is checked again inside the charged issue.
    const [slugged] = await this.db.query<{ entityId: string }[]>(
      'SELECT id AS "entityId" FROM entities WHERE id=entity_by_slug($1)',
      [slug],
    );
    const [tied] = slugged
      ? await this.tied(this.db, slugged.entityId, input.action, {
          anchors: false,
        })
      : [];
    if (!tied) throw new NotFoundException();
    const target = {
      entityId: slugged.entityId,
      stakeAddress: tied.stakeAddress,
    };
    const issued = await this.signer.createBoundChallenge<WalletLinkContext>({
      ...binding,
      stakeAddress: target.stakeAddress,
      context: { network, entityId: target.entityId, action: input.action },
      message: async (c) => {
        const entity = await this.managed(this.db, slug, session.stakeKey);
        const row = await this.keyAction(entity.id, input.action);
        if (
          entity.id !== c.context.entityId ||
          row.stakeAddress !== c.stakeAddress
        )
          throw new NotFoundException();
        if (c.networkId !== this.networkId()) return fail('wrong_network');
        return walletLinkMessage({ ...c.context, entityName: entity.name }, c);
      },
    });
    await this.db.query(
      `INSERT INTO entity_wallet_link_attempts(id,entity_id,network,action_ref,stake_address,issued_to,issued_at,expires_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        issued.challengeId,
        target.entityId,
        network,
        input.action,
        issued.stakeAddress,
        session.stakeKey,
        issued.issuedAt,
        issued.expiresAt,
      ],
    );
    // The session binding and stored context are never sent back to clients.
    return {
      challengeId: issued.challengeId,
      stakeAddress: issued.stakeAddress,
      networkId: issued.networkId,
      message: Buffer.from(issued.dataHex, 'hex').toString('utf8'),
      dataHex: issued.dataHex,
      issuedAt: issued.issuedAt,
      expiresAt: issued.expiresAt,
    };
  }

  /** A script return address of an action tied to this managed entity. */
  private async scriptAction(
    session: WalletLinkSession,
    slug: string,
    ref: string,
  ) {
    this.binding(session);
    const confirmations = this.confirmations();
    if (confirmations === null) return fail('method_unavailable', 503);
    const entity = await this.managed(this.db, slug, session.stakeKey);
    const [row] = await this.tied(this.db, entity.id, ref);
    if (!row) throw new NotFoundException();
    const kind = await this.chain.kind(row.stakeAddress, this.networkId());
    if (!kind) return fail('invalid_address');
    // Requirement 7: a key address is never asked for a transaction.
    if (kind === 'key') return fail('method_not_offered');
    const rewardAccount = await this.chain.rewardAccount(row.stakeAddress);
    if (!rewardAccount) return fail('chain_unavailable', 503);
    const cost: WalletLinkTransactionCost = {
      action: actionSummary(row),
      stakeAddress: row.stakeAddress,
      kind,
      rewardAccount,
      feeLovelace: TRANSACTION_COST.feeLovelace,
      depositLovelace: rewardAccount.registered
        ? null
        : TRANSACTION_COST.depositLovelace,
      chargeLovelace: '0',
      confirmations,
    };
    return { entity, cost };
  }

  /** Requirement 9: the fee, and the refundable deposit where it applies, before any challenge. */
  async transactionCost(
    session: WalletLinkSession,
    slug: string,
    input: WalletLinkChallengeInput,
  ): Promise<WalletLinkTransactionCost> {
    return (await this.scriptAction(session, slug, input.action)).cost;
  }

  /** The challenge a script address answers with its own transaction; it expires after 7 days. */
  async transactionChallenge(
    session: WalletLinkSession,
    slug: string,
    input: WalletLinkChallengeInput,
  ): Promise<WalletLinkTransactionChallenge> {
    const { entity, cost } = await this.scriptAction(
      session,
      slug,
      input.action,
    );
    const nonce = randomBytes(16).toString('hex');
    const metadata = linkMetadata(entity.id, input.action, nonce);
    const id = randomUUID();
    const issued = await this.db.transaction(async (m) => {
      // The claim is checked again under the entity lock, as every other link writer does.
      await this.managed(m, slug, session.stakeKey, true);
      const [{ open }] = await m.query<{ open: number }[]>(
        `SELECT count(*)::int AS open FROM entity_wallet_link_attempts
        WHERE entity_id=$1 AND network=$2 AND route='transaction' AND state='pending' AND expires_at>clock_timestamp()`,
        [entity.id, this.network()],
      );
      if (open >= OPEN_TRANSACTION_CHALLENGES)
        return fail('too_many_challenges', 429);
      // A transaction already found, or waiting for a person, is not hidden by a new challenge.
      const [busy] = await m.query<unknown[]>(
        `SELECT 1 FROM entity_wallet_link_attempts
        WHERE entity_id=$1 AND network=$2 AND action_ref=$3 AND state IN ('found','review')`,
        [entity.id, this.network(), input.action],
      );
      if (busy) return fail('proof_in_progress', 409);
      const [row] = await m.query<{ issuedAt: Date; expiresAt: Date }[]>(
        `INSERT INTO entity_wallet_link_attempts(id,entity_id,network,action_ref,stake_address,issued_to,issued_at,expires_at,route,address_kind,nonce)
        VALUES($1,$2,$3,$4,$5,$6,clock_timestamp(),clock_timestamp()+make_interval(days => $9),'transaction',$7,$8)
        RETURNING issued_at AS "issuedAt",expires_at AS "expiresAt"`,
        [
          id,
          entity.id,
          this.network(),
          input.action,
          cost.stakeAddress,
          session.stakeKey,
          cost.kind,
          nonce,
          TRANSACTION_CHALLENGE_DAYS,
        ],
      );
      return row;
    });
    this.logger.log(
      JSON.stringify({
        action: 'entity_wallet_link_transaction_challenge',
        session: session.sessionId,
        challengeId: id,
        entityId: entity.id,
        governanceAction: input.action,
        kind: cost.kind,
      }),
    );
    return {
      challengeId: id,
      stakeAddress: cost.stakeAddress,
      kind: cost.kind,
      metadata,
      issuedAt: new Date(issued.issuedAt).toISOString(),
      expiresAt: new Date(issued.expiresAt).toISOString(),
      cost: {
        feeLovelace: cost.feeLovelace,
        depositLovelace: cost.depositLovelace,
        chargeLovelace: cost.chargeLovelace,
      },
      confirmations: cost.confirmations,
    };
  }

  private progress(
    entityId: string,
    row: ManagedRow,
  ): WalletLinkTransactionProgress | null {
    if (row.route !== 'transaction' || !row.nonce) return null;
    const found = row.attemptState === 'found' || row.attemptState === 'review';
    return {
      metadata: linkMetadata(entityId, row.ref, row.nonce),
      txHash: found ? row.txHash : null,
      blockHeight: found && row.blockHeight ? Number(row.blockHeight) : null,
      blockTime: found ? iso(row.blockTime) : null,
      depth: found ? row.depth : null,
      confirmations: this.confirmations(),
      steps: {
        found,
        authorised: found,
        deep: row.attemptState === 'review',
      },
    };
  }

  async prove(
    session: WalletLinkSession,
    slug: string,
    input: WalletLinkProofInput,
  ): Promise<ManagedWalletLink> {
    const binding = this.binding(session);
    // Anyone but an approved claimant gets the same 404 before the proof is read.
    await this.managed(this.db, slug, session.stakeKey);
    const challenge = await this.signer.getBoundChallenge<WalletLinkContext>(
      input.challengeId,
      binding,
    );
    const context = challenge.context;
    if (context.network !== this.network()) return fail('wrong_network');
    if (context.action !== input.action) return fail('wrong_action');
    // Read the action before the entity lock is taken; its return address never changes.
    const actions = await readActionDisplay(this.gateway, [context.action], {
      anchors: false,
    });
    let id: string;
    try {
      id = await this.db.transaction(async (m) => {
        const entity = await this.managed(m, slug, session.stakeKey, true);
        if (entity.id !== context.entityId) return fail('wrong_entity');
        const row = await this.keyAction(entity.id, context.action, m, actions);
        if (row.stakeAddress !== challenge.stakeAddress)
          return fail('another_address_signed', 401);
        const attempt = await m.query<unknown[]>(
          `SELECT id FROM entity_wallet_link_attempts WHERE id=$1 AND entity_id=$2 AND route='signed_message' AND state<>'proved' FOR UPDATE`,
          [input.challengeId, entity.id],
        );
        if (!attempt.length) return fail('challenge_used', 401);
        await this.signer.verifyAndConsume(
          {
            challengeId: input.challengeId,
            signature: input.signature,
            signatureKey: input.signatureKey,
            stakeKey: challenge.stakeAddress,
          },
          binding,
        );
        await m.query(
          `UPDATE entity_wallet_link_attempts SET state='proved',failure=NULL,decided_at=clock_timestamp() WHERE id=$1`,
          [input.challengeId],
        );
        const linkId = await upsertLiveLink(m, {
          entityId: entity.id,
          network: context.network,
          actionRef: context.action,
          stakeAddress: challenge.stakeAddress,
          addressKind: 'key',
          method: input.method,
          attemptId: input.challengeId,
        });
        await new EntityRecordsRepository(m).append({
          entityId: entity.id,
          change: walletLinkChanges[input.method],
          author: 'The entity',
        });
        return linkId;
      });
    } catch (error) {
      await this.recordFailure(input.challengeId, context.entityId, error);
      throw error;
    }
    this.logger.log(
      JSON.stringify({
        action: 'entity_wallet_link_proved',
        session: session.sessionId,
        challengeId: input.challengeId,
        entityId: context.entityId,
        governanceAction: context.action,
        method: input.method,
      }),
    );
    return this.managedRow(session, slug, id);
  }

  /** A refused proof shows as Proof failed with its reason; other errors leave the attempt pending. */
  private async recordFailure(
    attemptId: string,
    entityId: string,
    error: unknown,
  ) {
    const code =
      error instanceof HttpException
        ? (error.getResponse() as { code?: string }).code
        : undefined;
    if (!code || !PROOF_FAILURES.has(code)) return;
    await this.db
      .query(
        `UPDATE entity_wallet_link_attempts SET state='failed',failure=$3,decided_at=clock_timestamp()
        WHERE id=$1 AND entity_id=$2 AND route='signed_message' AND state<>'proved'`,
        [attemptId, entityId, code],
      )
      .catch(() => undefined);
  }

  async list(
    session: WalletLinkSession,
    slug: string,
  ): Promise<ManagedWalletLink[]> {
    this.binding(session);
    const entity = await this.managed(this.db, slug, session.stakeKey);
    const rows = await this.db.query<ManagedRow[]>(MANAGED_LINKS_SQL, [
      entity.id,
      this.network(),
    ]);
    const actions = await readActionDisplayOrUnknown(
      this.gateway,
      rows.map((row) => row.ref),
    );
    return rows.map((row) => ({
      id: row.id,
      stakeAddress: row.stakeAddress,
      action: actionSummary({ ref: row.ref, title: actions.title(row.ref) }),
      kind: row.kind,
      state:
        row.state === 'linked'
          ? row.old
            ? 'last_confirmed'
            : 'linked'
          : row.state === 'pending'
            ? 'proof_pending'
            : row.state === 'failed'
              ? 'proof_failed'
              : (row.state as ManagedWalletLink['state']),
      method: row.method,
      provedAt: iso(row.provedAt),
      issuedAt: iso(row.issuedAt),
      expiresAt: iso(row.expiresAt),
      failure: row.failure,
      endedAt: iso(row.endedAt),
      reason: row.reason,
      sharedWithActions: actions.shared(row.ref),
      transaction: this.progress(entity.id, row),
    }));
  }

  private async managedRow(
    session: WalletLinkSession,
    slug: string,
    id: string,
  ) {
    const row = (await this.list(session, slug)).find((r) => r.id === id);
    if (!row) throw new NotFoundException();
    return row;
  }

  /** Ends a link in force: it leaves the public list in the same transaction as its Record entry. */
  private async end(
    m: EntityManager,
    entityId: string,
    linkId: string,
    by: 'The entity' | 'Lido Nation',
    reason: string,
  ) {
    const [link] = await m.query<{ address: string }[]>(
      `SELECT stake_address AS address FROM entity_wallet_links WHERE id=$1 AND entity_id=$2 AND state='linked' FOR UPDATE`,
      [linkId, entityId],
    );
    if (!link) throw new NotFoundException();
    await m.query(
      `UPDATE entity_wallet_links SET state=$2,ended_at=clock_timestamp(),ended_by=$3,reason=$4 WHERE id=$1`,
      [linkId, by === 'The entity' ? 'withdrawn' : 'revoked', by, reason],
    );
    await m.query(
      'UPDATE entities SET active_wallet_link_count=active_wallet_link_count-1 WHERE id=$1',
      [entityId],
    );
    const records = new EntityRecordsRepository(m);
    if (by === 'Lido Nation') {
      return records.appendTemplate(entityId, {
        key: 'link_revoked',
        params: { address: link.address, reason },
      });
    }
    return records.append({
      entityId,
      change: walletLinkChanges.withdrawn,
      author: by,
      reason,
    });
  }

  async withdraw(
    session: WalletLinkSession,
    slug: string,
    linkId: string,
    input: WalletLinkEndInput,
  ): Promise<ManagedWalletLink> {
    this.binding(session);
    const network = this.network();
    await this.db.transaction(async (m) => {
      const entity = await this.managed(m, slug, session.stakeKey, true);
      const [own] = await m.query<unknown[]>(
        'SELECT 1 FROM entity_wallet_links WHERE id=$1 AND network=$2',
        [linkId, network],
      );
      if (!own) throw new NotFoundException();
      await this.end(m, entity.id, linkId, 'The entity', input.reason);
    });
    this.logger.log(
      JSON.stringify({
        action: 'entity_wallet_link_withdrawn',
        session: session.sessionId,
        linkId,
      }),
    );
    return this.managedRow(session, slug, linkId);
  }

  async revoke(
    reviewer: Reviewer,
    entityId: string,
    linkId: string,
    input: WalletLinkEndInput,
  ) {
    return this.db.transaction(async (m) => {
      const entity = await m.query<unknown[]>(
        'SELECT id FROM entities WHERE id=$1 FOR UPDATE',
        [entityId],
      );
      const [own] = await m.query<unknown[]>(
        'SELECT 1 FROM entity_wallet_links WHERE id=$1 AND network=$2',
        [linkId, reviewer.network],
      );
      if (!entity.length || !own) throw new NotFoundException();
      const record = await this.end(
        m,
        entityId,
        linkId,
        'Lido Nation',
        input.reason,
      );
      await m.query(
        `INSERT INTO entity_review_audit(entity_id,network,reviewer_stake_address,decision,reason,details,record_id)
        VALUES($1,$2,$3,'wallet_link_revoked',$4,$5::jsonb,$6)`,
        [
          entityId,
          reviewer.network,
          reviewer.stakeKey,
          input.reason,
          JSON.stringify({ linkId }),
          record.id,
        ],
      );
      await EntityMessages.queue(
        m,
        'link_revoked',
        await EntityMessages.managers(m, [entityId]),
        { date: await EntityMessages.today(m), reason: input.reason },
      );
      return { id: linkId, state: 'revoked' as const, recordId: record.id };
    });
  }
}
