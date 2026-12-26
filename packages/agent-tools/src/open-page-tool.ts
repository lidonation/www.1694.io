import { z } from 'zod';
import { readBudgetRecord } from './budget-tools';
import { drepId } from './drep-tools';
import { pageUrlSchema, slugId } from './fields';
import { actionId } from './governance-action-tools';
import { readPublicNote } from './note-tools';
import type { PublicFetcher } from './public-fetcher';
import { directoryRows } from './search';
import { onChainId, surveyId } from './survey-tools';
import { defineTool } from './tool';
import { ToolError } from './tool-error';
import { readVoter, stakeAddressId } from './voter-tool';

type RecordPage = {
  id: RegExp;
  /** What an ID of this type looks like, for the agent. */
  expected: string;
  /** Path segments of the page of a record that exists. */
  find(id: string, api: PublicFetcher): Promise<string[]>;
};

const PROPOSAL_PAGES = 'cardano-governance-proposals';

/** The record types that have a page, named as in `search`. */
const recordPages = {
  drep: {
    id: drepId,
    expected:
      'a DRep ID that starts with drep1 or drep_script1, drep_always_abstain or drep_always_no_confidence',
    async find(id, api) {
      await api.get(['dreps', id, 'voter'], z.object({}));
      return ['dreps', id];
    },
  },
  governance_action: {
    id: actionId,
    expected:
      'an ID that starts with gov_action1, or a transaction hash with #index',
    async find(id, api) {
      const action = await api.get(
        ['governance-actions', id],
        z.object({ id: z.string() }),
      );
      return ['cardano-governance-actions', action.id];
    },
  },
  budget_proposal: {
    id: /^[^/\s]+$/,
    expected: 'the ID that search or list_budget_proposals gives',
    async find(id, api) {
      const { record } = await readBudgetRecord(
        id,
        z.object({ record: z.object({ id: z.string() }) }),
        api,
      );
      return [PROPOSAL_PAGES, record.id];
    },
  },
  survey: {
    id: surveyId,
    expected:
      'a transaction hash and index such as {hash}/0, or the number of a GovTool poll',
    async find(id, api) {
      const [, hash, index] = onChainId.exec(id) ?? [];
      if (hash) {
        const path = [hash.toLowerCase(), String(Number(index))];
        await api.get(['surveys', ...path], z.object({}));
        return ['cardano-governance-surveys', ...path];
      }
      // A GovTool poll is shown on the page of its proposal.
      const poll = await api.get(
        ['surveys', 'govtool', 'proposals', id],
        z.object({ routeId: z.string() }),
      );
      return [PROPOSAL_PAGES, poll.routeId];
    },
  },
  entity: {
    id: slugId,
    expected: 'a name as in its page address, such as cardano-foundation',
    async find(id, api) {
      // The old address of a merged entity gives the current one.
      const entity = await api.get(
        ['entities', id],
        z.object({ slug: z.string() }),
      );
      return ['cardano-treasury-funded-entities', entity.slug];
    },
  },
  mbo: {
    id: slugId,
    expected: 'a name as in its page address, such as intersect',
    async find(id, api) {
      const groups = await api.get(
        ['funding-groups'],
        directoryRows(z.object({ slug: z.string() })),
      );
      if (!groups.some((group) => group.slug === id))
        throw new ToolError('not_found');
      return ['cardano-mbos-groups', id];
    },
  },
  note: {
    id: /^[1-9]\d{0,8}$/,
    expected: 'the number that list_notes gives',
    async find(id, api) {
      const note = await readPublicNote(Number(id), api);
      return ['dreps', note.author.voterId, 'notes', String(note.id)];
    },
  },
  voter: {
    id: stakeAddressId,
    expected: 'a whole stake address that starts with stake1 or stake_test1',
    async find(id, api) {
      await readVoter(id, z.object({}), api);
      return ['voters', id];
    },
  },
} satisfies Record<string, RecordPage>;

type RecordType = keyof typeof recordPages;

/**
 * Finds the page of a record. The browser adapter then opens it, so this tool
 * is only for browsers.
 */
export const openPage = defineTool({
  name: 'open_page',
  description:
    "Opens the page of one record in the person's current 1694.io tab, in the language they are reading. Use it when the person asks to see the record, or to go on from an answer. Takes a record type and an ID from another tool, never a web address. An empty answer means that the page opened. If the person has unsaved changes, 1694.io asks them whether to leave and the page is not opened. Do not call it again then: the choice is theirs.",
  annotations: { readOnly: false, untrustedContent: false },
  input: z.object({
    type: z.enum(Object.keys(recordPages) as [RecordType, ...RecordType[]]),
    id: z
      .union([z.string().trim().min(1).max(200), z.int().positive()])
      .describe(
        'ID of the record, such as drep1…, gov_action1…, {hash}/{index} for a survey, or the last part of its page address.',
      ),
  }),
  output: z.object({
    url: pageUrlSchema.describe('The page that is now open.'),
  }),
  read({ type, id }, api) {
    const page: RecordPage = recordPages[type];
    // The # of an on-chain reference is written %23 in an address.
    const reference = String(id).replace(/%23(?=\d+$)/, '#');
    if (!page.id.test(reference))
      throw new ToolError(
        'invalid_input',
        undefined,
        `id: Expected ${page.expected}. A web address is not an ID.`,
      );
    return page.find(reference, api);
  },
  project: (path, { pageUrl }) => ({ url: pageUrl(...path) }),
});
