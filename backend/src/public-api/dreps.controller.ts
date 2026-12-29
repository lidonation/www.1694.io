import { Controller, NotFoundException } from '@nestjs/common';
import { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import type { DRepVoteFilter } from 'src/common/drep-votes.types';
import { drepDocumentText } from 'src/drep/drep-given-name';
import {
  type Metadata,
  profileCredential,
  resolveDrepMetadata,
  unloadedDrepMetadata,
} from 'src/drep/gateway-drep-profile';
import { MetadataFetcher } from 'src/drep/metadata-fetcher';
import { actionFreshness } from 'src/governance-actions/governance-action-freshness';
import { readActionSummaries } from 'src/governance-actions/action-summaries';
import {
  gatewayStatus,
  listLifecycle,
} from 'src/governance-actions/governance-actions.service';
import {
  governanceActionTypes,
  publicActionType,
} from 'src/governance-actions/governance-actions.schemas';
import { readDRepRationaleRate } from 'src/governance/drep-rationale-rate';
import type { DRepVoteRow } from 'src/governance/drep-votes';
import { GatewayActions, mapBounded } from 'src/governance/gateway-actions';
import {
  gatewayDrepVotesQuery,
  parseGatewayDrepVotes,
} from 'src/governance/gateway-drep-votes';
import { searchGovernance } from 'src/governance/gateway-governance-search';
import { GovernanceService } from 'src/governance/governance.service';
import {
  getPinnedDRep,
  getPinnedDRepPage,
  type PinnedDRepRow,
} from 'src/governance/pinned-drep-directory';
import { readProfileParticipation } from 'src/governance/profile-participation';
import type { RouteAnswer, RouteInput } from './contract';
import { getDRep, listDReps, listDRepVotes } from './dreps.routes';
import { Input, PublicRoute } from './public-route';
import { orUnavailable, unavailable } from './strict-gateway';

type Summary = RouteAnswer<typeof listDReps>['data'][number];
type Profile = Omit<
  RouteAnswer<typeof getDRep>['data'],
  'participation' | 'rationales'
>;

const PROFILE_STATES = {
  loaded: 'verified',
  invalid: 'unverified',
  unavailable: 'unavailable',
  missing: 'unavailable',
  none: 'none',
} as const satisfies Record<Metadata['status'], Summary['profileState']>;

@Controller()
export class PublicDRepsController {
  constructor(
    private readonly chain: BlockfrostService,
    private readonly governance: GovernanceService,
    private readonly actions: GatewayActions,
    private readonly documents: MetadataFetcher,
  ) {}

  @PublicRoute(listDReps)
  async list(
    @Input() { q, status, page, pageSize }: RouteInput<typeof listDReps>,
  ): Promise<RouteAnswer<typeof listDReps>> {
    const [found, chainEpoch] = await Promise.all([
      q
        ? this.search(q, status, page, pageSize)
        : this.browse(status, page, pageSize),
      this.governance.getChainEpoch(),
    ]);
    // Together: only a changed document is read here, from its own address, and one
    // slow address must not hold up the others.
    const dreps = await Promise.all(found.rows.map((row) => this.present(row)));
    return {
      data: dreps,
      page: {
        number: page,
        size: pageSize,
        totalItems: found.total,
        totalPages: Math.ceil(found.total / pageSize),
      },
      freshness: actionFreshness(
        { updated_at: found.updatedAt, epoch: found.epoch },
        chainEpoch,
      ),
    };
  }

  @PublicRoute(getDRep)
  async read(
    @Input() input: RouteInput<typeof getDRep>,
  ): Promise<RouteAnswer<typeof getDRep>> {
    const { id, row, freshness } = await this.find(input.id);
    const [profile, participation] = await Promise.all([
      this.present(row),
      orUnavailable(
        'DRep participation',
        readProfileParticipation(this.chain, id),
      ),
    ]);
    return {
      data: {
        ...profile,
        participation: {
          voted: participation.participation,
          actions: participation.total_actions,
          percent: participation.rate,
          sinceEpoch: participation.window.registration_epoch,
          reason:
            participation.reason === 'unknown_drep'
              ? 'registration_unavailable'
              : participation.reason,
        },
        rationales: await this.rationales(id, participation.reason),
      },
      freshness,
    };
  }

  @PublicRoute(listDRepVotes)
  async votes(
    @Input() input: RouteInput<typeof listDRepVotes>,
  ): Promise<RouteAnswer<typeof listDRepVotes>> {
    const { page, pageSize, vote, type, actionStatus } = input;
    const { id } = await this.find(input.id);
    const query = gatewayDrepVotesQuery(pageSize, (page - 1) * pageSize, {
      vote: vote?.replaceAll('-', '_') as DRepVoteFilter | undefined,
      actionType: type ? governanceActionTypes[type] : undefined,
      status: actionStatus ? gatewayStatus(actionStatus) : undefined,
    });
    const [{ record, history, freshness }, chainEpoch] = await Promise.all([
      orUnavailable(
        'DRep votes',
        this.chain
          .getGatewayDrepVotingData('drep-voting-record', query, id)
          .then((answer) => parseGatewayDrepVotes(answer, pageSize)),
      ),
      this.governance.getChainEpoch(),
    ]);
    // The gateway's record has no titles.
    const actions = await readActionSummaries(
      this.actions,
      record.rows.map(actionRefOf),
      null,
    );
    return {
      data: record.rows.map((row) => ({
        actionId: row.id,
        title: actions.get(actionRefOf(row))?.title ?? null,
        type: publicActionType.get(row.governance_type) ?? null,
        actionStatus: listLifecycle(
          row.status as Parameters<typeof listLifecycle>[0],
        ),
        ...ballotOf(row),
      })),
      page: {
        number: page,
        size: pageSize,
        totalItems: record.total_items,
        totalPages: Math.ceil(record.total_items / pageSize),
      },
      freshness: actionFreshness(
        { updated_at: freshness.updatedAt, epoch: freshness.epoch },
        chainEpoch,
      ),
      totals: totalsOf(record, history),
    };
  }

  /** The DRep an ID names, in either of its forms, or a 404. */
  private async find(input: string) {
    const id = profileCredential(input);
    if (!id) throw new NotFoundException('DRep not found');
    const [found, chainEpoch] = await Promise.all([
      orUnavailable('DRep directory', getPinnedDRep(this.chain, id)),
      this.governance.getChainEpoch(),
    ]);
    // People can also delegate to a credential that never registered.
    if (!found?.row.registered && !found?.row.retired)
      throw new NotFoundException('DRep not found');
    return {
      id,
      row: found.row,
      freshness: actionFreshness(
        { updated_at: found.updatedAt, epoch: found.chainEpoch },
        chainEpoch,
      ),
    };
  }

  private async browse(
    status: 'active' | 'inactive' | undefined,
    page: number,
    limit: number,
  ) {
    const found = await getPinnedDRepPage(this.chain, {
      page,
      limit,
      registration: 'registered',
      ...(status && { status }),
    });
    if (!found) throw unavailable('DRep directory');
    return {
      rows: found.rows,
      total: found.pagination.total,
      updatedAt: found.freshness.updatedAt,
      epoch: found.freshness.chainEpoch,
    };
  }

  private async search(
    q: string,
    status: 'active' | 'inactive' | undefined,
    page: number,
    size: number,
  ) {
    const { hits, total, updatedAt, epoch } = await searchGovernance(
      this.chain,
      q,
      {
        type: 'drep',
        include_retired: 'false',
        sort: 'voting_power',
        order: 'desc',
        ...(status && { drep_status: status }),
      },
      { offset: (page - 1) * size, size },
    );
    const rows = await mapBounded(hits, async ({ id }) => {
      const found = await orUnavailable(
        'DRep directory',
        getPinnedDRep(this.chain, id),
      );
      if (!found) throw unavailable('DRep directory');
      return found.row;
    });
    return { rows, total, updatedAt, epoch };
  }

  private async present(row: PinnedDRepRow): Promise<Profile> {
    const { metadata, unverifiedName } = await resolveDrepMetadata(
      metadataOf(row),
      this.documents,
    );
    const body =
      metadata.status === 'loaded'
        ? (metadata.document.body as Record<string, unknown>)
        : {};
    const name = drepDocumentText(body.givenName) ?? unverifiedName;
    const image = drepDocumentText(
      (body.image as { contentUrl?: unknown } | null)?.contentUrl,
    );
    return {
      id: row.drep_id,
      credential: row.has_script ? 'script' : 'key',
      name,
      nameVerified: name === null ? null : metadata.status === 'loaded',
      profileState: PROFILE_STATES[metadata.status],
      status: statusOf(row),
      votingPowerLovelace: row.amount,
      delegators: row.delegating_addresses,
      actionsVotedOn: row.voted_actions,
      profile: {
        documentUrl: row.metadata?.url ?? null,
        documentHash: row.metadata?.hash ?? null,
        objectives: drepDocumentText(body.objectives),
        motivations: drepDocumentText(body.motivations),
        qualifications: drepDocumentText(body.qualifications),
        // A picture can also be written into the document itself, as a `data:` address.
        imageUrl: image && /^(https?|ipfs):\/\//i.test(image) ? image : null,
      },
    };
  }

  private async rationales(
    id: string,
    reason: string | null,
  ): Promise<RouteAnswer<typeof getDRep>['data']['rationales']> {
    if (reason === 'history_unverified')
      return {
        votes: null,
        withRationale: null,
        percent: null,
        throughEpoch: null,
        reason,
      };
    const { votes, verified, snapshotEpoch } = await orUnavailable(
      'DRep rationales',
      readDRepRationaleRate(this.chain, id),
    );
    return {
      votes,
      withRationale: verified,
      percent: votes ? (verified / votes) * 100 : null,
      throughEpoch: snapshotEpoch,
      reason: null,
    };
  }
}

const actionRefOf = (row: DRepVoteRow) => `${row.tx_hash}#${row.cert_index}`;

function statusOf(row: PinnedDRepRow): Summary['status'] {
  if (row.retired) return 'retired';
  return row.active ? 'active' : 'inactive';
}

/** What the directory says about the document, before anything else is read. */
function metadataOf({ metadata }: PinnedDRepRow): Metadata {
  if (!metadata) return { status: 'none' };
  const { url, hash, json_metadata } = metadata;
  const unloaded = unloadedDrepMetadata(metadata);
  if (unloaded) return unloaded;
  const { body } = json_metadata as { body?: unknown };
  return body !== null && typeof body === 'object' && !Array.isArray(body)
    ? {
        status: 'loaded',
        anchor: { url, hash },
        document: json_metadata as Extract<
          Metadata,
          { status: 'loaded' }
        >['document'],
      }
    : { status: 'invalid' };
}

function ballotOf(row: DRepVoteRow) {
  const vote = row.vote as 'yes' | 'no' | 'abstain' | null;
  return {
    vote: vote ?? ('did-not-vote' as const),
    voted: vote && {
      epoch: row.vote_epoch,
      date: row.vote_time && new Date(row.vote_time).toISOString(),
    },
    txHash: row.vote_tx_hash,
    rationale:
      vote && row.anchor_url
        ? { url: row.anchor_url, hash: row.anchor_hash }
        : null,
  };
}

function totalsOf(
  {
    totals,
    registration_epoch,
  }: ReturnType<typeof parseGatewayDrepVotes>['record'],
  history: ReturnType<typeof parseGatewayDrepVotes>['history'],
): RouteAnswer<typeof listDRepVotes>['totals'] {
  let reason: string | null = null;
  if (history === 'unverified') reason = 'history_unverified';
  else if (!totals || registration_epoch === null)
    reason = 'registration_unavailable';
  else if (!totals.actions) reason = 'no_closed_actions';
  if (reason)
    return { yes: null, no: null, abstain: null, didNotVote: null, reason };
  const { yes, no, abstain, didNotVote } = totals;
  return { yes, no, abstain, didNotVote, reason };
}
