import { z } from 'zod';
import axios from '@/services/axiosInstance';
import {
  canonicalGovernanceActionId,
  governanceActionRef,
} from '@/lib/governanceActionId';
import { surveyListPage, type SurveyListRow } from './surveys.contract';

const hash = z.string().regex(/^[0-9a-f]{64}$/);
const index = z.number().int().min(0).max(65535);
export const surveyLinkReference = z.object({ tx: hash, index });
export type SurveyLinkReference = z.infer<typeof surveyLinkReference>;
const epoch = z.number().int().nonnegative();
const ref = z.object({ txHash: hash, index });
export const linkKit = z.object({
  '@context': z.record(z.string(), z.unknown()),
  body: z.object({
    cip179: z.object({
      specVersion: z.literal(5),
      kind: z.literal('survey-link'),
      surveyTxId: hash,
      surveyIndex: index,
    }),
  }),
  submitActionInEpoch: epoch.nullable(),
});
const line = z.discriminatedUnion('status', [
  z.object({ status: z.literal('pass') }),
  z.object({
    status: z.literal('fail'),
    reason: z.string(),
    message: z.string(),
  }),
  z.object({ status: z.literal('not_yet'), message: z.string() }),
]);
export const anchorCheckResult = z.object({
  hash: line,
  context: line,
  kind: line,
  survey: line,
  surveyIndex: line,
  endEpoch: line,
});
export type AnchorCheckResult = z.infer<typeof anchorCheckResult>;

export async function getLinkKit(
  { tx, index }: SurveyLinkReference,
  signal?: AbortSignal,
) {
  const { data } = await axios.get(`/surveys/${tx}/${index}/link-kit`, {
    signal,
  });
  const kit = linkKit.parse(data);
  if (
    kit.body.cip179.surveyTxId !== tx ||
    kit.body.cip179.surveyIndex !== index
  )
    throw new Error('Survey link kit reference mismatch');
  return kit;
}

export async function checkSurveyAnchor(input: {
  url: string;
  hash?: string;
  actionId?: string;
}) {
  const { data } = await axios.post('/surveys/anchor-check', input);
  return anchorCheckResult.parse(data);
}

const assignment = z.object({
  action: z.string(),
  drep: ref.nullable(),
  stakeholder: ref.extend({ source: z.string().optional() }).nullable(),
  spo: ref.nullable(),
  committee: ref.nullable(),
});

export async function getActionSurveys(id: string, signal?: AbortSignal) {
  const action = canonicalGovernanceActionId(id);
  if (!action) throw new Error('Invalid governance action ID');
  const rows = new Map<string, SurveyListRow>();
  const cursors = new Set<string>();
  let after: string | null = null;
  do {
    const { data } = await axios.get('/surveys', {
      signal,
      withCredentials: false,
      params: { action, ...(after && { after }) },
    });
    const page = surveyListPage.parse(data);
    for (const row of page.data)
      rows.set(`${row.tx_hash}#${row.survey_index}`, row);
    after = page.next_cursor;
    if (after && (cursors.has(after) || cursors.size >= 24))
      throw new Error('Survey pagination did not complete');
    if (after) cursors.add(after);
  } while (after);
  return [...rows.values()];
}

/** The survey each role answers for an open action. */
export async function getActionAssignment(
  action: string,
  signal?: AbortSignal,
) {
  const actionRef = governanceActionRef(action);
  if (!actionRef) throw new Error('Invalid governance action ID');
  const { data } = await axios.get(
    `/voting-center/actions/${encodeURIComponent(actionRef)}/survey`,
    { signal, withCredentials: false },
  );
  const result = assignment.parse(data);
  if (result.action !== actionRef)
    throw new Error('Voting Center action reference mismatch');
  return result;
}

export const assignedSurveys = ({
  drep,
  stakeholder,
  spo,
  committee,
}: z.infer<typeof assignment>) =>
  [drep, stakeholder, spo, committee].filter((entry) => entry !== null);

export function splitActionSurveys(
  rows: SurveyListRow[],
  action: string,
  selection: readonly z.infer<typeof ref>[] = [],
) {
  const linked: { survey: SurveyListRow; selected: boolean }[] = [];
  const failed: { survey: SurveyListRow; reason?: string | null }[] = [];
  const reference = governanceActionRef(action);
  for (const survey of rows) {
    const links = survey.linked_actions.filter(
      ({ tx_hash, index }) => `${tx_hash}#${index}` === reference,
    );
    if (links.some(({ valid }) => valid))
      linked.push({
        survey,
        selected: selection.some(
          ({ txHash, index }) =>
            txHash === survey.tx_hash && index === survey.survey_index,
        ),
      });
    else if (links.length)
      failed.push({ survey, reason: links[0].invalid_reason });
  }
  return { linked, failed };
}
