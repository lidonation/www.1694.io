import { z } from 'zod';

const id = z.string().regex(/^[a-zA-Z0-9_-]+$/);
const date = z.iso.datetime({ offset: true });
const count = z.int().nonnegative();
const power = z.union([count, z.string().regex(/^\d+$/)]);
const ballotStatus = z.enum(['draft', 'pending', 'open', 'closed']);
const httpUrl = z.url({ protocol: /^https?$/ });
const source = z.enum(['legacy', 'hydra']);
const ballot = z.looseObject({
  _id: id,
  title: z.string(),
  status: ballotStatus,
  votePeriodStart: date.nullish(),
  votePeriodEnd: date.nullish(),
  votingPowerByGroup: z.record(z.string(), power).nullish(),
});
export const ballotSchema = z.discriminatedUnion('source', [
  ballot.extend({
    source: z.literal('legacy'),
    proposalSource: z
      .looseObject({ externalBallotId: z.null().optional() })
      .nullish(),
  }),
  ballot.extend({
    source: z.literal('hydra'),
    proposalSource: z.looseObject({ externalBallotId: id }),
  }),
]);

const option = z.union([
  z.looseObject({ id: z.literal(1), label: z.literal('Yes') }),
  z.looseObject({ id: z.literal(-1), label: z.literal('No') }),
  z.looseObject({ id: z.literal(2), label: z.literal('No') }),
  z.looseObject({ id: z.literal('abstain'), label: z.literal('Abstain') }),
]);
type OptionId = z.infer<typeof option>['id'];
const voteLabel = z.enum(['Yes', 'No', 'Abstain']);
const tally = z
  .looseObject({
    id: z.union([
      z.literal(1),
      z.literal(-1),
      z.literal(2),
      z.literal('abstain'),
    ]),
    label: voteLabel,
    count,
    votingPower: power,
  })
  .refine((value) => option.safeParse(value).success, 'Invalid result option');
const tallies = z.array(tally);
const groups = z.record(
  z.string(),
  z.looseObject({ results: tallies, totalVotes: count }),
);
const participation = z.looseObject({
  totalVotingPower: z.record(z.string(), power),
  voterCount: z.record(z.string(), count),
});
const result = z.looseObject({
  _id: id,
  proposalId: id,
  ballotId: id,
  ballotSource: source,
  source: z.enum(['live', 'final', 'certified']).optional(),
  certifiedAt: date.nullish(),
  certifiedSnapshotId: id.nullish(),
  certifiedVersion: z.int().positive().nullish(),
  results: tallies.nullish(),
  resultsByGroup: groups.nullish(),
  certifiedResults: tallies.nullish(),
  certifiedResultsByGroup: groups.nullish(),
  ballotParticipation: participation.nullish(),
  proposalParticipation: participation.nullish(),
  participatingAbstainers: participation.nullish(),
});

const upstream = z.looseObject({
  apiUrl: httpUrl,
  contentHash: z
    .string()
    .regex(/^[0-9a-f]{64}$/i)
    .optional(),
  viewUrl: httpUrl.optional(),
});
const proposalBase = z.looseObject({
  _id: id,
  ballotId: id,
  title: z.string(),
  ballotStatus: ballotStatus.optional(),
  status: z.enum(['live', 'withdrawn', 'draft']).optional(),
  summary: z.string().nullish(),
  version: z.union([id, count]).nullish(),
  voteOptions: z.array(option),
  result: result.nullish(),
  // The detail endpoint serves a flat results array, unlike proposal pages.
  results: tallies.nullish(),
});

export function ekklesiaProposalSchema(moduleBase: URL) {
  const prefix = `${moduleBase.pathname}proposals/`;
  return z
    .discriminatedUnion('voteType', [
      proposalBase.extend({
        voteType: z.literal('default'),
        data: z.looseObject({ upstream: z.null().optional() }).nullish(),
      }),
      proposalBase.extend({
        voteType: z.literal('choice'),
        data: z.looseObject({ upstream }),
      }),
    ])
    .superRefine((row, ctx) => {
      const hydra = row.voteType === 'choice';
      const expected: OptionId[] = hydra ? [1, 2] : [1, -1, 'abstain'];
      const declared = new Set(row.voteOptions.map(({ id }) => id));
      if (
        row.voteOptions.length !== expected.length ||
        !expected.every((optionId) => declared.has(optionId))
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['voteOptions'],
          message: 'Unexpected declared vote options',
        });
      }
      if (hydra) {
        const target = URL.parse(row.data.upstream.apiUrl);
        if (
          !target ||
          target.origin !== moduleBase.origin ||
          target.username ||
          target.password ||
          target.search ||
          target.hash ||
          !target.pathname.startsWith(prefix) ||
          !id.safeParse(target.pathname.slice(prefix.length)).success
        ) {
          ctx.addIssue({
            code: 'custom',
            path: ['data', 'upstream', 'apiUrl'],
            message: 'Expected a proposal URL on the configured module',
          });
        }
      }
      const value = row.result;
      if (
        value &&
        (value.proposalId !== row._id ||
          value.ballotId !== row.ballotId ||
          value.ballotSource !== (hydra ? 'hydra' : 'legacy'))
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['result'],
          message: 'Result identity does not match the proposal',
        });
      }
      for (const options of [
        row.results,
        value?.results,
        value?.certifiedResults,
        ...Object.values(value?.resultsByGroup ?? {}).map(
          ({ results }) => results,
        ),
        ...Object.values(value?.certifiedResultsByGroup ?? {}).map(
          ({ results }) => results,
        ),
      ]) {
        if (
          options &&
          (new Set(options.map(({ id }) => id)).size !== options.length ||
            options.some(({ id }) => id !== 'abstain' && !declared.has(id)))
        ) {
          ctx.addIssue({
            code: 'custom',
            path: ['result'],
            message: 'Unexpected or duplicate result option',
          });
          break;
        }
      }
    });
}

export const voterSummarySchema = z.looseObject({
  userId: id,
  lastVoteAt: date.nullish(),
});
/** One ballot's entry in a voter record; `projectVoter` applies it to the budget ballot only. */
export const voterBallotSchema = z.looseObject({
  _id: id,
  status: ballotStatus,
  votingPower: power,
  proposals: z.array(
    z.looseObject({ proposalId: id, vote: z.array(voteLabel) }),
  ),
});
export const voterSchema = z.looseObject({
  userId: id,
  lastVoteDate: date.nullish(),
  // A voter record also lists other Ekklesia ballots, such as elections whose
  // labels are candidate names. Their entries are not read.
  votes: z.array(z.looseObject({ _id: id })),
});

export const voteSchema = z.looseObject({
  _id: id,
  slug: id,
  title: z.string(),
  submissionStartDate: date.nullish(),
  submissionEndDate: date.nullish(),
  reviewStartDate: date.nullish(),
  reviewEndDate: date.nullish(),
  votingStartDate: date.nullish(),
  votingEndDate: date.nullish(),
  votingUrl: httpUrl.nullish(),
  metaData: z
    .looseObject({
      strategyFramework: z
        .looseObject({
          pillars: z.array(z.looseObject({ _id: id, title: z.string() })),
        })
        .nullish(),
    })
    .nullish(),
});

export const moduleProposalSchema = z.looseObject({
  _id: id,
  voteId: id,
  title: z.string(),
  summary: z.string().nullish(),
  status: z.enum(['live', 'withdrawn', 'draft']),
  version: count,
  commentCount: count.optional(),
  metaData: z
    .looseObject({
      totalBudget: z
        .union([z.number().nonnegative(), z.string().regex(/^\d+$/)])
        .nullish(),
      proposerDetails: z.looseObject({}).nullish(),
    })
    .nullish(),
});
