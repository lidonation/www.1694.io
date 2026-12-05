import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In } from 'typeorm';
import { Proposal } from 'src/entities/governance/proposal.entity';
import {
  CurrentProposalReader,
  ProposalDetail,
  ProposalSummary,
  VoteCounts,
} from './governance-read.contract';

@Injectable()
export class AppProposalAdapter implements CurrentProposalReader {
  constructor(@InjectDataSource('default') private readonly db: DataSource) {}

  async search(query: string): Promise<ProposalSummary[]> {
    const proposals = await this.db
      .getRepository(Proposal)
      .createQueryBuilder('proposal')
      .where('proposal.id ILIKE :query', { query: `%${query}%` })
      .orWhere('proposal.txHash ILIKE :query', { query: `%${query}%` })
      .orWhere('proposal.governanceType ILIKE :query', { query: `%${query}%` })
      .orderBy('proposal.createdAt', 'DESC')
      .limit(20)
      .getMany();
    return proposals.map(serialize);
  }

  async summaries(ids: string[]): Promise<ProposalSummary[]> {
    if (!ids.length) return [];
    return (await this.db.getRepository(Proposal).findBy({ id: In(ids) })).map(
      serialize,
    );
  }

  async detail(id: string): Promise<ProposalDetail | null> {
    const proposal = await this.db
      .getRepository(Proposal)
      .createQueryBuilder('proposal')
      .leftJoinAndSelect('proposal.metadata', 'metadata')
      .where('proposal.id = :id', { id })
      .getOne();
    if (!proposal) return null;

    const voteRows: { voter_role: string; vote: string; count: string }[] =
      await this.db.query(
        `SELECT voter_role, vote, COUNT(*) as count
         FROM proposal_votes
         WHERE proposal_id = $1
         GROUP BY voter_role, vote`,
        [id],
      );
    const votes: VoteCounts = {};
    for (const row of voteRows) {
      if (!votes[row.voter_role]) votes[row.voter_role] = {};
      votes[row.voter_role][row.vote] = parseInt(row.count, 10);
    }
    return {
      ...serialize(proposal),
      metadata: proposal.metadata
        ? {
            url: proposal.metadata.url,
            hash: proposal.metadata.hash,
            body: proposal.metadata.jsonMetadata,
          }
        : null,
      votes,
    };
  }
}

function serialize(proposal: Proposal): ProposalSummary {
  return {
    id: proposal.id,
    txHash: proposal.txHash,
    certIndex: proposal.certIndex,
    governanceType: proposal.governanceType,
    governanceDescription: proposal.governanceDescription,
    depositLovelace: proposal.depositLovelace,
    returnStakeAddress: proposal.returnStakeAddress,
    ratifiedEpoch: proposal.ratifiedEpoch,
    enactedEpoch: proposal.enactedEpoch,
    droppedEpoch: proposal.droppedEpoch,
    expiredEpoch: proposal.expiredEpoch,
    expirationEpoch: proposal.expirationEpoch,
    blockTime: proposal.blockTime,
    createdAt: proposal.createdAt,
    updatedAt: proposal.updatedAt,
  };
}
