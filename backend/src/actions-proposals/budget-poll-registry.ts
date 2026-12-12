import {
  Inject,
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { BUDGET_REGISTRY_AUTHORITY } from './budget-registry.contract';
import { BudgetUpstreamRefusal } from './budget-upstream';
import type {
  BudgetRegistryAuthority,
  BudgetPollRegistry,
  RegistryPoll,
} from './budget-registry.contract';

/** SQL storage is not itself proof that an upstream record is still current. */
@Injectable()
export class LocalBudgetPollRegistry implements BudgetPollRegistry {
  constructor(
    private readonly db: DataSource,
    @Optional()
    @Inject(BUDGET_REGISTRY_AUTHORITY)
    private readonly authority?: BudgetRegistryAuthority,
  ) {}
  async withCurrent<T>(
    proposalId: string,
    operation: (
      poll: RegistryPoll,
      manager: EntityManager,
      beginMutation: () => Promise<void>,
    ) => Promise<T>,
  ): Promise<T> {
    if (!this.authority)
      throw new ServiceUnavailableException(
        'The local poll authority is unavailable.',
      );
    return this.authority.withCurrent(proposalId, async (revision) => {
      let started = false;
      const clearIntent = (runner: Pick<EntityManager, 'query'>) =>
        runner.query(
          'DELETE FROM budget_poll_registry_intent WHERE proposal_id=$1',
          [proposalId],
        );
      try {
        return await this.db.transaction(async (manager) => {
          await this.lock(manager, proposalId);
          const [row]: {
            proposal_id: string;
            poll_id: string;
            is_open: boolean;
            revision: string;
            certain: boolean;
          }[] = await manager.query(
            'SELECT * FROM budget_poll_registry WHERE proposal_id=$1 FOR UPDATE',
            [proposalId],
          );
          const pending: unknown[] = await manager.query(
            'SELECT 1 FROM budget_poll_registry_intent WHERE proposal_id=$1',
            [proposalId],
          );
          if (!row?.certain || row.revision !== revision || pending.length)
            throw new ServiceUnavailableException(
              'The local poll state is uncertain.',
            );
          const responses: {
            response_id: string;
            drep_key: string;
            vote: boolean;
          }[] = await manager.query(
            'SELECT response_id,drep_key,vote FROM budget_poll_registry_response WHERE poll_id=$1',
            [row.poll_id],
          );
          const beginMutation = async () => {
            if (started)
              throw new ServiceUnavailableException(
                'A mutation is already in progress.',
              );
            // Separate commit before network: survives transaction rollback and process death.
            await this.db.query(
              'INSERT INTO budget_poll_registry_intent(proposal_id) VALUES($1)',
              [proposalId],
            );
            started = true;
          };
          const value = await operation(
            {
              proposalId: row.proposal_id,
              pollId: row.poll_id,
              open: row.is_open,
              responses: responses.map((r) => ({
                id: r.response_id,
                drepKey: r.drep_key,
                vote: r.vote,
              })),
            },
            manager,
            beginMutation,
          );
          // Cleared in the same commit as the response, receipt and registry rows.
          if (started) await clearIntent(manager);
          return value;
        });
      } catch (error) {
        // A definitive upstream refusal applied nothing; only ambiguity keeps the intent.
        if (started && error instanceof BudgetUpstreamRefusal)
          await clearIntent(this.db);
        throw error;
      }
    });
  }

  /** Trusted producer only, never exposed as an HTTP route. Publish a complete set,
   * under the same external-writer fence required by withCurrent; never a TTL cache.
   */
  async replace(poll: RegistryPoll, revision: string): Promise<void> {
    await this.db.transaction(async (manager) => {
      await this.lock(manager, poll.proposalId);
      const previous: { poll_id: string }[] = await manager.query(
        'SELECT poll_id FROM budget_poll_registry WHERE proposal_id=$1',
        [poll.proposalId],
      );
      // A replacement may include an external same-choice update. Without a
      // producer-verified per-response revision, no old receipt is provably current.
      await manager.query(
        'DELETE FROM budget_response_weight WHERE poll_id=ANY($1::text[])',
        [[poll.pollId, ...previous.map((p) => p.poll_id)]],
      );
      await manager.query(
        'DELETE FROM budget_poll_registry_intent WHERE proposal_id=$1',
        [poll.proposalId],
      );
      await manager.query(
        'DELETE FROM budget_poll_registry WHERE proposal_id=$1',
        [poll.proposalId],
      );
      await manager.query(
        'INSERT INTO budget_poll_registry(proposal_id,poll_id,revision,is_open,certain) VALUES($1,$2,$3,$4,true)',
        [poll.proposalId, poll.pollId, revision, poll.open],
      );
      await manager.query(
        `INSERT INTO budget_poll_registry_response(poll_id,response_id,drep_key,vote)
        SELECT $1,id,drep_key,vote FROM jsonb_to_recordset($2::jsonb) AS r(id text,drep_key text,vote boolean)`,
        [
          poll.pollId,
          JSON.stringify(
            poll.responses.map((r) => ({
              id: r.id,
              drep_key: r.drepKey,
              vote: r.vote,
            })),
          ),
        ],
      );
    });
  }
  async invalidate(proposalId: string): Promise<void> {
    await this.db.transaction(async (manager) => {
      await this.lock(manager, proposalId);
      await manager.query(
        'UPDATE budget_poll_registry SET certain=false WHERE proposal_id=$1',
        [proposalId],
      );
    });
  }
  private async lock(
    manager: EntityManager,
    proposalId: string,
  ): Promise<void> {
    await manager.query(
      'SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))',
      ['budget-poll-registry', proposalId],
    );
  }
}
