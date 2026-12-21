import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { readActionFunding } from 'src/governance-actions/governance-action-funding';

/**
 * Budget proposals tied to one governance action in the stored funding
 * cycles (#796): the ids the budget proposal OG images are keyed by, the same
 * links the action page lists under its origin.
 */
@Injectable()
export class BudgetProposalLinks {
  constructor(@InjectDataSource('default') private readonly db: DataSource) {}

  async ids(actionRef: string): Promise<string[]> {
    const { proposals } = await readActionFunding(this.db, actionRef);
    return [...new Set(proposals.map((proposal) => proposal.id))];
  }
}
