import { HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { EntityMessages } from '../entity-messages/entity-messages';
import { EntityRecordsRepository } from '../entity-registry/entity-records.repository';
import type { Reviewer } from '../entity-review/entity-review.contract';
import type {
  PlutusDecisionInput,
  PlutusReviewItem,
  WalletLinkMetadata,
} from './entity-wallet-links.contract';
import { actionSummary } from './entity-wallet-links.public';
import { PLUTUS_QUEUE_SQL } from './entity-wallet-links.sql';

type QueueRow = {
  id: string;
  entityId: string;
  entityName: string;
  slug: string | null;
  ref: string;
  stakeAddress: string;
  title: string | null;
  txHash: string;
  txIndex: number | null;
  blockHeight: string;
  blockTime: Date;
  metadata: WalletLinkMetadata;
  scriptHash: string;
  scriptType: PlutusReviewItem['script']['version'];
  scriptSize: number | null;
  scriptCbor: string;
  issuedAt: Date;
  foundAt: Date;
};

const EXPLORER = {
  mainnet: 'https://cardanoscan.io',
  preview: 'https://preview.cardanoscan.io',
} as const;

/**
 * A Plutus script's transaction is never accepted automatically (requirement 10):
 * the chain watcher leaves it here, and a person publishes or refuses it.
 */
@Injectable()
export class PlutusLinkReviewService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  private item(row: QueueRow, network: Reviewer['network']): PlutusReviewItem {
    return {
      id: row.id,
      entity: { id: row.entityId, name: row.entityName, slug: row.slug },
      action: { ...actionSummary(row), stakeAddress: row.stakeAddress },
      transaction: {
        hash: row.txHash,
        index: row.txIndex,
        blockHeight: Number(row.blockHeight),
        blockTime: new Date(row.blockTime).toISOString(),
        metadata: row.metadata,
      },
      script: {
        hash: row.scriptHash,
        version: row.scriptType,
        size: row.scriptSize,
        cbor: row.scriptCbor,
        // The script is a witness of this transaction; the explorer shows it there.
        explorerUrl: `${EXPLORER[network as keyof typeof EXPLORER] ?? EXPLORER.preview}/transaction/${row.txHash}`,
      },
      issuedAt: new Date(row.issuedAt).toISOString(),
      foundAt: new Date(row.foundAt).toISOString(),
    };
  }

  /** Oldest first. */
  async queue(reviewer: Reviewer): Promise<PlutusReviewItem[]> {
    const rows = await this.db.query<QueueRow[]>(PLUTUS_QUEUE_SQL, [
      reviewer.network,
      null,
    ]);
    return rows.map((row) => this.item(row, reviewer.network));
  }

  async read(reviewer: Reviewer, id: string): Promise<PlutusReviewItem> {
    const [row] = await this.db.query<QueueRow[]>(PLUTUS_QUEUE_SQL, [
      reviewer.network,
      id,
    ]);
    if (!row) throw new NotFoundException();
    return this.item(row, reviewer.network);
  }

  /**
   * Publish: the link, its Record entry, the manager's message and the private audit,
   * in one transaction. Refuse: nothing public; the manager sees Proof failed with the reason.
   */
  async decide(reviewer: Reviewer, id: string, input: PlutusDecisionInput) {
    return this.db.transaction(async (m) => {
      const [found] = await m.query<{ entityId: string }[]>(
        `SELECT entity_id AS "entityId" FROM entity_wallet_link_attempts WHERE id=$1 AND network=$2`,
        [id, reviewer.network],
      );
      if (!found) throw new NotFoundException();
      // Entity before attempt, as every other wallet-link writer locks them.
      await m.query('SELECT id FROM entities WHERE id=$1 FOR UPDATE', [
        found.entityId,
      ]);
      const [row] = await m.query<QueueRow[]>(
        `${PLUTUS_QUEUE_SQL.replace('LIMIT 100', '')} FOR UPDATE OF a`,
        [reviewer.network, id],
      );
      if (!row)
        throw new HttpException(
          { code: 'already_decided', message: 'already_decided' },
          409,
        );
      const managers = await EntityMessages.managers(m, [row.entityId]);
      if (input.decision === 'refuse') {
        await m.query(
          `UPDATE entity_wallet_link_attempts SET state='failed',failure='refused_by_reviewer',reason=$2,decided_at=clock_timestamp() WHERE id=$1`,
          [id, input.reason],
        );
        await this.audit(m, reviewer, row, 'plutus_link_refused', input.reason);
        await EntityMessages.queue(m, 'link_refused', managers, {
          reason: input.reason,
        });
        return { id, decision: 'refused' as const };
      }
      await m.query(
        `UPDATE entity_wallet_link_attempts SET state='proved',decided_at=clock_timestamp() WHERE id=$1`,
        [id],
      );
      const [live] = await m.query<{ id: string }[]>(
        `SELECT id::text FROM entity_wallet_links WHERE entity_id=$1 AND network=$2 AND action_ref=$3 AND state='linked' FOR UPDATE`,
        [row.entityId, reviewer.network, row.ref],
      );
      let linkId = live?.id;
      if (linkId) {
        await m.query(
          `UPDATE entity_wallet_links SET stake_address=$2,address_kind='plutus_script',method='transaction_reviewed',proved_at=clock_timestamp(),attempt_id=$3 WHERE id=$1`,
          [linkId, row.stakeAddress, id],
        );
      } else {
        linkId = randomUUID();
        await m.query(
          `INSERT INTO entity_wallet_links(id,entity_id,network,action_ref,stake_address,address_kind,state,method,proved_at,attempt_id)
          VALUES($1,$2,$3,$4,$5,'plutus_script','linked','transaction_reviewed',clock_timestamp(),$6)`,
          [
            linkId,
            row.entityId,
            reviewer.network,
            row.ref,
            row.stakeAddress,
            id,
          ],
        );
        await m.query(
          'UPDATE entities SET active_wallet_link_count=active_wallet_link_count+1 WHERE id=$1',
          [row.entityId],
        );
      }
      const record = await new EntityRecordsRepository(m).appendTemplate(
        row.entityId,
        {
          key: 'plutus_link_published',
          params: {
            address: row.stakeAddress,
            action: row.title ?? actionSummary(row).id,
          },
        },
      );
      await this.audit(
        m,
        reviewer,
        row,
        'plutus_link_published',
        'Plutus script read; link published',
        record.id,
      );
      await EntityMessages.queue(m, 'link_published', managers, {
        date: await EntityMessages.today(m),
      });
      return {
        id,
        decision: 'published' as const,
        linkId,
        recordId: record.id,
      };
    });
  }

  private audit(
    m: Pick<DataSource['manager'], 'query'>,
    reviewer: Reviewer,
    row: QueueRow,
    decision: string,
    reason: string,
    recordId: string | null = null,
  ) {
    return m.query(
      `INSERT INTO entity_review_audit(entity_id,network,reviewer_stake_address,decision,reason,details,record_id)
      VALUES($1,$2,$3,$4,$5,$6::jsonb,$7)`,
      [
        row.entityId,
        reviewer.network,
        reviewer.stakeKey,
        decision,
        reason,
        JSON.stringify({
          attemptId: row.id,
          action: row.ref,
          txHash: row.txHash,
        }),
        recordId,
      ],
    );
  }
}
