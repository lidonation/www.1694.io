import { z } from 'zod';
import {
  drepName,
  drepNameShape,
  drepNameSource,
  oneLine,
  pageUrlSchema,
} from './fields';
import type { PublicFetcher } from './public-fetcher';
import { defineTool } from './tool';
import { ToolError } from './tool-error';

/** Past choices in a result: as many as always fit. */
const HISTORY_SIZE = 4;

const count = z.int().nonnegative();

/** Two of the choices are not DReps, but the API lists them under DRep IDs. */
const automaticChoices = {
  drep_always_abstain: 'always_abstain',
  drep_always_no_confidence: 'always_no_confidence',
} as const;
const choice = z.enum(['drep', ...Object.values(automaticChoices)]);

const response = z.object({
  history_available: z.boolean(),
  current_delegation: z.object({
    kind: z.enum([...choice.options, 'none']),
    drep_id: z.string().nullable(),
    source: z.enum([
      'blockfrost',
      'local_snapshot',
      'unavailable',
      'not_applicable',
    ]),
  }),
  delegationHistory: z.array(
    z.object({
      drep_id: z.string(),
      ...drepNameSource,
      timestamp: z.string().nullish(),
      delegation_epoch: count.nullish(),
      is_current: z.boolean(),
    }),
  ),
});
type HistoryRow = z.output<typeof response>['delegationHistory'][number];

const choiceShape = {
  drepId: z.string().optional(),
  name: drepNameShape.name.optional(),
  verified: drepNameShape.verified,
  date: z.string().optional().describe('When it was chosen.'),
  epoch: count.optional(),
};

function choiceFields(row: HistoryRow) {
  const automatic = automaticChoices[
    row.drep_id as keyof typeof automaticChoices
  ] as (typeof automaticChoices)[keyof typeof automaticChoices] | undefined;
  const { name, ...rest } = drepName(row);
  return {
    choice: automatic ?? ('drep' as const),
    ...(!automatic && {
      drepId: row.drep_id,
      name: name && oneLine(name, 40),
      ...rest,
    }),
    date: row.timestamp?.slice(0, 10),
    epoch: row.delegation_epoch ?? undefined,
  };
}

export const stakeAddressId = /^stake(_test)?1[02-9ac-hj-np-z]{53}$/;

/** The voter of an address, as the fields that `voter` names. */
export async function readVoter<Schema extends z.ZodType>(
  stakeAddress: string,
  voter: Schema,
  api: PublicFetcher,
) {
  try {
    return await api.get(['voters', stakeAddress], voter);
  } catch (error) {
    if (error instanceof ToolError && error.code === 'invalid_input')
      throw new ToolError(
        'invalid_input',
        undefined,
        'This stake address is mistyped, or it is from another Cardano network.',
      );
    throw error;
  }
}

export const getVoter = defineTool({
  name: 'get_voter',
  description:
    "Says which DRep one Cardano voter (an ada holder) gives its voting power to now, and its earlier choices. Needs the voter's exact stake address: voters cannot be listed or searched. For a DRep use get_drep. To see how the voter's DRep voted, use get_drep_votes with its drepId.",
  annotations: { readOnly: true, untrustedContent: true },
  input: z.object({
    stakeAddress: z
      .string()
      .trim()
      .regex(
        stakeAddressId,
        'Expected a whole stake address that starts with stake1 or stake_test1. For a DRep ID use get_drep.',
      )
      .describe('The address of the voter page ends in it.'),
  }),
  output: z.object({
    url: pageUrlSchema,
    stakeAddress: z.string(),
    delegation: z
      .object({ choice: z.enum([...choice.options, 'none']), ...choiceShape })
      .optional()
      .describe(
        'The choice now. None: the voter has no DRep or automatic option.',
      ),
    history: z
      .array(z.object({ choice, ...choiceShape }))
      .optional()
      .describe(
        `The latest ${HISTORY_SIZE} choices, newest first, the current one included.`,
      ),
    historyTotal: count.optional().describe('Choices ever made.'),
    unavailable: z
      .array(z.enum(['delegation', 'history']))
      .optional()
      .describe('Parts that could not be read now. They may exist.'),
  }),
  read: ({ stakeAddress }, api) => readVoter(stakeAddress, response, api),
  project(raw, { input, pageUrl }) {
    const { kind, drep_id, source } = raw.current_delegation;
    const known = source === 'blockfrost' || source === 'local_snapshot';
    const current = raw.delegationHistory.find((row) => row.is_current);
    const unavailable = [
      ...(known ? [] : ['delegation' as const]),
      ...(raw.history_available ? [] : ['history' as const]),
    ];
    return {
      url: pageUrl('voters', input.stakeAddress),
      stakeAddress: input.stakeAddress,
      ...(known && {
        delegation: {
          ...(current && choiceFields(current)),
          choice: kind,
          // The ledger may name the same DRep by an older form of its ID.
          ...(drep_id && { drepId: drep_id }),
        },
      }),
      ...(raw.history_available && {
        history: raw.delegationHistory.slice(0, HISTORY_SIZE).map(choiceFields),
        historyTotal: raw.delegationHistory.length,
      }),
      ...(unavailable.length > 0 && { unavailable }),
    };
  },
});
