import type { EkklesiaClient } from '../budget-upstream/ekklesia.client';
import type { ProposalModuleClient } from '../budget-upstream/proposal-module.client';
import type {
  UpstreamCache,
  UpstreamRead,
} from '../budget-upstream/upstream-http';

type ModuleProposal = Awaited<
  ReturnType<ProposalModuleClient['listProposals']>
>['data'][number];
type BallotProposal = Awaited<
  ReturnType<EkklesiaClient['listBallotProposals']>
>['data'][number];
type Ballot = Awaited<ReturnType<EkklesiaClient['getBallot']>>['data'];

export interface CycleKey {
  group_slug: string;
  cycle_slug: string;
}

export interface CycleSource extends CycleKey {
  module_vote_slug: string | null;
  module_vote_id: string | null;
  ballot_id: string | null;
  etags: Partial<Record<string, UpstreamCache>>;
}

export interface ProposalProjection {
  moduleId: string | null;
  ballotId: string | null;
  payload: { module?: ModuleProposal; ballot?: BallotProposal };
  contentHash: string | null;
  updatedAt: string | null;
  withdrawn: boolean;
}

function project(
  module?: ModuleProposal,
  ballot?: BallotProposal,
): ProposalProjection {
  const dates = [module?.updatedAt, ballot?.updatedAt]
    .filter(
      (date): date is string =>
        typeof date === 'string' && Number.isFinite(Date.parse(date)),
    )
    .map((date) => Date.parse(date));
  return {
    moduleId: module?._id ?? null,
    ballotId: ballot?._id ?? null,
    payload: { ...(module && { module }), ...(ballot && { ballot }) },
    contentHash:
      ballot?.voteType === 'choice'
        ? (ballot.data.upstream.contentHash ?? null)
        : null,
    updatedAt: dates.length ? new Date(Math.max(...dates)).toISOString() : null,
    withdrawn: module?.status === 'withdrawn' || ballot?.status === 'withdrawn',
  };
}

function projectResult(ballot: BallotProposal) {
  const result = ballot.result;
  if (!result && !ballot.results) return null;
  const certified = Boolean(result?.certifiedAt);
  if (
    certified &&
    (!result.certifiedSnapshotId ||
      result.certifiedVersion == null ||
      !result.certifiedResults?.length ||
      ballot.voteOptions.some(
        ({ id }) => !result.certifiedResults.some((option) => option.id === id),
      ))
  ) {
    throw new Error('Incomplete Ekklesia certification');
  }
  return {
    ballotId: ballot._id,
    state: certified ? 'certified' : 'live',
    options: {
      results: certified
        ? result.certifiedResults
        : (result?.results ?? ballot.results ?? []),
      resultsByGroup: certified
        ? result.certifiedResultsByGroup
        : result?.resultsByGroup,
      source: result?.source,
    },
    participation: {
      ballotParticipation: result?.ballotParticipation,
      proposalParticipation: result?.proposalParticipation,
      participatingAbstainers: result?.participatingAbstainers,
    },
    certifiedAt: certified ? result.certifiedAt : null,
    certifiedSnapshotId: certified ? result.certifiedSnapshotId : null,
    certifiedVersion: certified ? result.certifiedVersion : null,
  };
}
export type ResultProjection = NonNullable<ReturnType<typeof projectResult>>;

function matchesModule(ballot: Ballot, voteId: string | null) {
  return (
    ballot.source === 'hydra' &&
    ballot.proposalSource.externalBallotId === voteId
  );
}

/** Resolve all pages and joins before any proposals or results are written. */
export async function readCycle(
  source: CycleSource,
  moduleClient: ProposalModuleClient,
  ekklesia: EkklesiaClient,
) {
  const etags = { ...source.etags };
  async function read<T>(
    key: string,
    load: (cache?: UpstreamCache) => Promise<UpstreamRead<T>>,
  ) {
    const response = await load(etags[key]);
    etags[key] = response.cache;
    return response.data;
  }

  let voteId = source.module_vote_id;
  const moduleRows = new Map<string, ModuleProposal>();
  if (source.module_vote_slug) {
    const vote = await read('moduleVote', (cache) =>
      moduleClient.getVote(source.module_vote_slug, cache),
    );
    if (voteId && voteId !== vote._id)
      throw new Error('Configured slug resolves to a different module vote');
    voteId = vote._id;
    const rows = await read('moduleProposals', (cache) =>
      moduleClient.listProposals(vote._id, cache),
    );
    for (const row of rows) moduleRows.set(row._id, row);
  }

  let ballot: Ballot | undefined;
  if (source.ballot_id) {
    ballot = await read('ballot', (cache) =>
      ekklesia.getBallot(source.ballot_id, cache),
    );
    if (
      source.module_vote_slug
        ? !matchesModule(ballot, voteId)
        : ballot.source !== 'legacy'
    ) {
      throw new Error('Configured ballot does not match the cycle source');
    }
  } else if (voteId) {
    // Search the configured API rather than fetching an upstream-supplied votingUrl.
    const ballots = await read('ballotDiscovery', (cache) =>
      ekklesia.listBallots(cache),
    );
    const matches = ballots.filter((row) => matchesModule(row, voteId));
    if (matches.length > 1)
      throw new Error('Multiple ballots match the module vote');
    ballot = matches[0];
  }
  if (ballot) delete etags.ballotDiscovery;

  const attached = new Map<string, BallotProposal>();
  const legacy: BallotProposal[] = [];
  const results: ResultProjection[] = [];
  let proposalCount = 0;
  const hasBallotProposals =
    ballot?.status === 'open' || ballot?.status === 'closed';
  if (hasBallotProposals) {
    const rows = await read('ballotProposals', (cache) =>
      ekklesia.listBallotProposals(ballot._id, cache),
    );
    proposalCount = rows.length;
    for (const row of rows) {
      if ((row.voteType === 'choice') !== (ballot.source === 'hydra'))
        throw new Error('Proposal does not match the ballot source');
      let moduleDraft = false;
      if (row.voteType === 'choice') {
        // The client has already validated exact origin and path shape.
        const moduleId = new URL(row.data.upstream.apiUrl).pathname
          .split('/')
          .pop();
        const module = moduleRows.get(moduleId);
        if (!module)
          throw new Error('Ballot proposal is not in the current module vote');
        if (attached.has(moduleId))
          throw new Error(
            'Multiple ballot proposals link to one module proposal',
          );
        attached.set(moduleId, row);
        moduleDraft = module.status === 'draft';
      } else {
        legacy.push(row);
      }
      if (row.status !== 'draft' && !moduleDraft) {
        const result = projectResult(row);
        if (result) results.push(result);
      }
    }
  }

  return {
    voteId,
    ballotId: ballot?._id ?? null,
    ballotVoting: ballot && {
      status: ballot.status,
      start: ballot.votePeriodStart ?? null,
      end: ballot.votePeriodEnd ?? null,
      proposalCount,
    },
    proposals: [
      ...[...moduleRows.values()].map((row) =>
        project(row, attached.get(row._id)),
      ),
      ...legacy.map((row) => project(undefined, row)),
    ],
    results,
    etags,
  };
}
