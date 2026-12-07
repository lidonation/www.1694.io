import { DRep } from '@emurgo/cardano-serialization-lib-nodejs';
import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { bech32 } from 'bech32';
import { DataSource } from 'typeorm';
import { STAKEHOLDER } from '../action-surveys/action-surveys.contract';
import { candidates, matching } from '../action-surveys/action-survey.store';
import { GatewayActions } from '../governance/gateway-actions';
import {
  ChainHistorySource,
  HISTORY_MAX_CERTIFICATES,
  HISTORY_PAGE_SQL,
  parseCertificates,
} from '../voter/chain-history-source';
import type { ChainCertificate } from '../voter/chain-history.types';
import { actionFacts, drepNameSql, type ActionFacts } from './drep-queue.store';
import type { Choice } from './drep-queue.contract';
import type {
  DelegatorRecord,
  RecordPeriod,
  RecordStatus,
} from './delegator-record.contract';
import { RECORD_ANSWERS_SQL, RECORD_VOTES_SQL } from './delegator-record.sql';

type AnswerRow = {
  action: string;
  expiry: number;
  hash: string;
  index: number;
  slot: string;
  tx_index: number;
  answers: { tag: number; question: number; option?: number }[] | null;
};
type VoteRow = {
  action: string;
  period: string | null;
  vote: Choice | null;
  rationale: string | null;
  open: boolean;
};
const choices = ['yes', 'no', 'abstain'] as const;
/** About 20 minutes of Cardano slots: older CIP-179 cursors are stale. */
const MAX_INDEX_LAG_SLOTS = 1200n;
const canonicalDrep = (id: string) => DRep.from_bech32(id).to_bech32(true);
const compare = (
  slot: string,
  tx: number,
  otherSlot: string,
  otherTx: number,
) =>
  slot === otherSlot ? tx - otherTx : BigInt(slot) < BigInt(otherSlot) ? -1 : 1;

export interface DelegationPeriod {
  id: string;
  drep: string;
  start_slot: string;
  start_tx: number;
  end_slot: string | null;
  end_tx: number | null;
  fromEpoch: number;
  toEpoch: number | null;
}

/**
 * Newest first. A repeated delegation to the same DRep continues the open
 * period; a deregistration or an automatic option ends it.
 */
export function delegationPeriods(
  certificates: ChainCertificate[],
): DelegationPeriod[] {
  const periods: DelegationPeriod[] = [];
  for (const cert of certificates) {
    const last = periods.at(-1);
    const open = last?.end_slot === null ? last : undefined;
    const real = !!cert.drep_id && !!cert.chain_id;
    if (open && real && open.drep === cert.drep_id) continue;
    if (open) {
      open.end_slot = cert.slot;
      open.end_tx = cert.tx_index;
      open.toEpoch = cert.epoch;
    }
    if (real)
      periods.push({
        id: `${cert.tx_hash}:${cert.cert_index}`,
        drep: cert.drep_id,
        start_slot: cert.slot,
        start_tx: cert.tx_index,
        end_slot: null,
        end_tx: null,
        fromEpoch: cert.epoch,
        toEpoch: null,
      });
  }
  return periods.reverse();
}

@Injectable()
export class DelegatorRecordService {
  private readonly logger = new Logger(DelegatorRecordService.name);

  constructor(
    private readonly db: DataSource,
    private readonly chain: ChainHistorySource,
    private readonly gateway: GatewayActions,
  ) {}

  async read(address: string, delegatedTo: string): Promise<DelegatorRecord> {
    try {
      const stake = Buffer.from(bech32.fromWords(bech32.decode(address).words));
      const { answers, cursor } = await this.db.transaction(
        'REPEATABLE READ',
        async (db) => {
          const [cursor]: { slot: string; block_hash: string }[] =
            await db.query(
              'SELECT slot::text, block_hash FROM cip179_index_state WHERE id = 1',
            );
          if (!cursor)
            throw new Error('CIP-179 index has not been initialized');
          const rows: AnswerRow[] = await db.query(RECORD_ANSWERS_SQL, [
            stake.subarray(1).toString('hex'),
            stake[0] >> 4 === 0xe ? 0 : 1,
            STAKEHOLDER,
          ]);
          const lookup = await candidates(
            db,
            rows.map(({ hash, index }) => ({ txHash: hash, index })),
          );
          const selected = new Map<string, AnswerRow & { choice: Choice }>();
          for (const row of rows) {
            if (selected.has(row.action)) continue;
            const survey = matching(lookup, row.hash, row.index, row.expiry);
            if (!survey?.roles.includes(STAKEHOLDER)) continue;
            const option = row.answers?.find(
              (a) => a.tag === 1 && a.question === survey.question,
            )?.option;
            const choice = choices.find((c) => survey.options[c] === option);
            if (choice) selected.set(row.action, { ...row, choice });
          }
          return { answers: [...selected.values()], cursor };
        },
      );
      return await this.chain
        .readSnapshot(async (query, tip) => {
          const lag = BigInt(tip.slot) - BigInt(cursor.slot);
          if (
            lag < 0n ||
            lag > MAX_INDEX_LAG_SLOTS ||
            !(
              await query(
                `SELECT 1 FROM block WHERE hash=decode($1,'hex') AND slot_no=$2`,
                [cursor.block_hash, cursor.slot],
              )
            ).length
          )
            throw new Error(
              'CIP-179 index is stale or no longer on the canonical chain',
            );
          const periods = delegationPeriods(
            parseCertificates(
              await query(HISTORY_PAGE_SQL, [
                address,
                tip.slot,
                '-1',
                -1,
                -1,
                HISTORY_MAX_CERTIFICATES + 1,
              ]),
            ),
          );
          const current = periods[0];
          if (
            !current ||
            current.end_slot !== null ||
            canonicalDrep(current.drep) !== delegatedTo
          )
            throw new Error(
              'Current delegation does not match the history snapshot',
            );
          const [{ epoch }] = await query<{ epoch: number }>(
            `SELECT epoch_no AS epoch FROM block WHERE hash=decode($1,'hex')`,
            [tip.block_hash],
          );
          const votes = new Map(
            (answers.length
              ? await query<VoteRow>(RECORD_VOTES_SQL, [
                  answers.map((a) => a.action),
                  JSON.stringify(periods),
                  tip.slot,
                  epoch,
                ])
              : []
            ).map((row) => [row.action, row]),
          );
          const summaries = new Map<string, RecordPeriod>(
            periods.map((p) => [
              p.id,
              {
                id: p.id,
                drep: canonicalDrep(p.drep),
                name: null,
                fromEpoch: p.fromEpoch,
                toEpoch: p.toEpoch,
                counts: { matched: 0, different: 0, didNotVote: 0, waiting: 0 },
              },
            ]),
          );
          const actions = answers.flatMap((answer) => {
            const result = votes.get(answer.action);
            if (!result || BigInt(answer.slot) > BigInt(tip.slot))
              throw new Error('Answer is ahead of the history snapshot');
            const period =
              result.period ??
              periods.find(
                (p) =>
                  compare(
                    answer.slot,
                    answer.tx_index,
                    p.start_slot,
                    p.start_tx,
                  ) >= 0 &&
                  (p.end_slot === null ||
                    compare(
                      answer.slot,
                      answer.tx_index,
                      p.end_slot,
                      p.end_tx,
                    ) < 0),
              )?.id;
            if (!period) return [];
            const status: RecordStatus = result.vote
              ? result.vote === answer.choice
                ? 'matched'
                : 'different'
              : result.open
                ? 'waiting'
                : 'didNotVote';
            summaries.get(period).counts[status]++;
            return [
              {
                action: answer.action,
                period,
                answer: answer.choice,
                vote: result.vote,
                status,
                rationale: result.rationale,
              },
            ];
          });
          return {
            credential: address,
            currentPeriod: current.id,
            periods: [...summaries.values()],
            actions,
            epoch,
          };
        })
        .then(async ({ epoch, ...record }) => {
          const ids = [...new Set(record.periods.map((p) => p.drep))];
          const aliases = ids.flatMap((id) => [
            id,
            DRep.from_bech32(id).to_bech32(false),
          ]);
          const names: { drep_id: string; name: string | null }[] =
            await this.db.query(
              `SELECT DISTINCT ON (d.drep_id) d.drep_id, ${drepNameSql('d')} AS name
          FROM dreps d WHERE d.drep_id=ANY($1) ORDER BY d.drep_id,d.updated_at DESC`,
              [aliases],
            );
          const byDrep = new Map(
            names
              .filter((row) => row.name)
              .map((row) => [canonicalDrep(row.drep_id), row.name]),
          );
          for (const period of record.periods)
            period.name = byDrep.get(period.drep) ?? null;
          const facts = record.actions.length
            ? await actionFacts(
                this.gateway,
                record.actions.map(({ action }) => action),
                epoch,
              )
            : new Map<string, ActionFacts>();
          return {
            ...record,
            actions: record.actions.map((action) => {
              const fact = facts.get(action.action);
              return {
                ...action,
                title: fact?.title ?? null,
                type: fact?.type ?? null,
                closesAt: fact?.closesAt ?? null,
              };
            }),
          };
        });
    } catch (error) {
      this.logger.warn(
        `Delegator record unavailable: ${error instanceof Error ? `${error.name}: ${error.message}` : 'unknown error'}`,
      );
      throw new ServiceUnavailableException('Delegator record unavailable', {
        cause: error,
      });
    }
  }
}
