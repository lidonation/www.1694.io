import { loadGovernanceTallies } from 'src/governance/governance-tally-source';
import { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Proposal } from 'src/entities/governance/proposal.entity';

/** Indexed governance action reference: `<tx hash>#<index>`. */
export const ACTION_REFERENCE = /^([a-f0-9]{64})#(\d+)$/;

@Injectable()
export class ProposalsService {
  constructor(
    @InjectDataSource('default')
    private readonly dataSource: DataSource,
    private readonly blockfrostService: BlockfrostService,
  ) {}

  async getProposalByQuery(query: string) {
    const pattern = `%${query.replace(/[\\%_]/g, '\\$&')}%`;
    const proposals = await this.dataSource
      .getRepository(Proposal)
      .createQueryBuilder('proposal')
      .leftJoin('proposal.metadata', 'metadata')
      .addSelect([
        'metadata.proposalId',
        'metadata.jsonMetadata',
        'metadata.error',
        'metadata.anchorCheck',
      ])
      .where('proposal.id ILIKE :query', { query: pattern })
      .orWhere('proposal.txHash ILIKE :query', { query: pattern })
      .orWhere('proposal.governanceType ILIKE :query', { query: pattern })
      // Match only the title proposalContent() would return, never an untrusted anchor's.
      .orWhere(
        `COALESCE(metadata.anchor_check,'match')='match'
          AND COALESCE(jsonb_typeof(metadata.error),'null')='null'
          AND COALESCE(metadata.json_metadata->'body'->'title'->>'@value',
            CASE WHEN jsonb_typeof(metadata.json_metadata->'body'->'title')='string'
              THEN metadata.json_metadata->'body'->>'title' END) ILIKE :query`,
        { query: pattern },
      )
      .orderBy('proposal.createdAt', 'DESC')
      .limit(20)
      .getMany();

    return proposals.map((p) => ({
      ...this.serializeProposal(p),
      title: this.proposalContent(p).title,
    }));
  }

  async getProposalById(id: string) {
    const reference = ACTION_REFERENCE.exec(id);
    if (
      reference &&
      (!Number.isSafeInteger(Number(reference[2])) ||
        Number(reference[2]) > 65535)
    )
      throw new NotFoundException('Action index is out of range');
    const builder = this.dataSource
      .getRepository(Proposal)
      .createQueryBuilder('proposal')
      .leftJoinAndSelect('proposal.metadata', 'metadata');
    const proposal = await (
      reference
        ? builder.where(
            'proposal.txHash = :txHash AND proposal.certIndex = :certIndex',
            { txHash: reference[1], certIndex: Number(reference[2]) },
          )
        : builder.where('proposal.id = :id', { id })
    ).getOne();

    if (!proposal) throw new NotFoundException(`Proposal ${id} not found`);

    const tallies = await loadGovernanceTallies(
      this.dataSource,
      this.blockfrostService,
      [proposal.id],
    );
    const tally = tallies.get(proposal.id);
    const [facts] = await this.dataSource.query<
      Array<{
        withdrawals: {
          address: string;
          amountLovelace: string;
          isScript: boolean;
        }[];
        epochs: { epoch: number; start: string; end: string }[];
      }>
    >(
      `SELECT
      (SELECT COALESCE(jsonb_agg(jsonb_build_object('address',stake_address,'amountLovelace',amount_lovelace::text,'isScript',is_script) ORDER BY stake_address),'[]'::jsonb) FROM proposal_withdrawals WHERE proposal_id=$1) AS withdrawals,
      (SELECT COALESCE(jsonb_agg(jsonb_build_object('epoch',epoch_no,'start',start_time,'end',end_time)),'[]'::jsonb) FROM governance_epochs WHERE epoch_no=ANY($2::integer[])) AS epochs`,
      [
        proposal.id,
        [
          proposal.submissionEpoch,
          proposal.ratifiedEpoch,
          proposal.enactedEpoch,
          proposal.expiredEpoch,
          proposal.droppedEpoch,
          proposal.expirationEpoch,
        ].filter((e) => typeof e === 'number'),
      ],
    );
    const date = (raw: Date | string | null | undefined) =>
      raw && Number.isFinite(new Date(raw).getTime())
        ? new Date(raw).toISOString()
        : null;
    const point = (epoch: number | null | undefined, end = false) => ({
      epoch: epoch ?? null,
      date: date(
        facts?.epochs?.find((e) => e.epoch === epoch)?.[end ? 'end' : 'start'],
      ),
    });
    const terminal = [
      ['enacted', proposal.enactedEpoch],
      ['ratified', proposal.ratifiedEpoch],
      ['expired', proposal.expiredEpoch],
      ['dropped', proposal.droppedEpoch],
    ] as const;
    const reached = terminal.find(([, epoch]) => typeof epoch === 'number');
    let status: string = reached?.[0] ?? 'unknown';
    if (!reached && tally?.tallyState === 'open') status = 'voting';
    const { title, body } = this.proposalContent(proposal);
    const endEpoch =
      proposal.enactedEpoch ??
      proposal.ratifiedEpoch ??
      proposal.expiredEpoch ??
      proposal.droppedEpoch;
    let meaning = 'No enactment recorded.';
    if (proposal.governanceType === 'info_action')
      meaning = 'An info action is not enacted. The vote is a signal.';
    else if (typeof proposal.enactedEpoch === 'number') {
      meaning = `Enacted in epoch ${proposal.enactedEpoch}`;
      if (
        proposal.withdrawalTotalLovelace !== null &&
        proposal.withdrawalTotalLovelace !== undefined
      )
        meaning += ` · ${proposal.withdrawalTotalLovelace} lovelace withdrawn`;
    }

    return {
      ...this.serializeProposal(proposal),
      actionRef: `${proposal.txHash}#${proposal.certIndex}`,
      readAt: date(proposal.updatedAt),
      title,
      status,
      meaning,
      submissionEpoch: proposal.submissionEpoch ?? null,
      withdrawalTotalLovelace: proposal.withdrawalTotalLovelace ?? null,
      withdrawals: facts?.withdrawals ?? [],
      withdrawalsAvailability:
        proposal.factsVersion > 0 ? 'measured' : 'not imported',
      lifecycle: {
        submission: {
          epoch: proposal.submissionEpoch ?? null,
          date: date(proposal.blockTime),
        },
        ratification: point(proposal.ratifiedEpoch),
        enactment: point(proposal.enactedEpoch),
        end:
          typeof endEpoch === 'number'
            ? point(endEpoch)
            : point(proposal.expirationEpoch, true),
      },
      metadata: proposal.metadata
        ? {
            url: proposal.metadata.url,
            hash: proposal.metadata.hash,
            body,
            state: proposal.metadata.anchorCheck ?? null,
          }
        : null,
      votes: tally?.voteCounts ?? {},
      ...tally,
    };
  }

  private proposalContent(proposal: Proposal) {
    const metadata = proposal.metadata;
    const trusted =
      metadata &&
      !metadata.error &&
      (metadata.anchorCheck === 'match' ||
        metadata.anchorCheck === null ||
        metadata.anchorCheck === undefined);
    const body: unknown = trusted ? metadata.jsonMetadata : null;
    const object = (value: unknown): Record<string, unknown> =>
      value && typeof value === 'object' && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : {};
    const rawTitle = object(object(body).body).title;
    let title: string | null = null;
    if (typeof rawTitle === 'string') title = rawTitle;
    else if (typeof object(rawTitle)['@value'] === 'string')
      title = object(rawTitle)['@value'] as string;
    return { title, body };
  }

  private serializeProposal(proposal: Proposal) {
    return {
      id: proposal.id,
      txHash: proposal.txHash,
      certIndex: proposal.certIndex,
      governanceType: proposal.governanceType,
      governanceDescription: proposal.governanceDescription as unknown,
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
}
