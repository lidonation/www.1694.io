import { z } from 'zod';
import {
  countValue,
  epochValue,
  figureSlot,
  ogFrame,
  row,
  spacer,
  statusChip,
  title,
  type OgFigure,
} from '../kit';
import { ogText } from '../og-text';
import { defineOgType } from '../og-type';
import {
  GOVERNANCE_ACTION_WORK_OG_THROTTLE_MS,
  OG_DEFAULT_LOCALE,
  type OgLocale,
} from '../queue';
import {
  allActionIds,
  governanceActionSource,
  sourceApi,
} from './governance-action';

/**
 * The Work done tab of an enacted treasury withdrawal (#980): how many of its
 * milestones are paid, and the totals of the public work in its code.
 */

export const GOVERNANCE_ACTION_WORK_OG = 'governance-action-work';

const milestone = z.object({
  position: z.number().int(),
  state: z.string(),
});
/** The slice of `GET /governance-actions/:id` the image shows. */
export const fundedActionSource = governanceActionSource
  .pick({
    id: true,
    title: true,
    type: true,
    status: true,
    anchor: true,
    lifecycle: true,
  })
  .extend({
    treasury: z
      .object({
        distribution: z
          .object({
            contracts: z.array(
              z.object({
                id: z.string(),
                instance: z.string().optional(),
                milestones: z.array(milestone).optional(),
              }),
            ),
          })
          .nullish(),
        tracking: z
          .object({
            matches: z.array(
              z.object({
                instanceId: z.string().nullable(),
                projectId: z.string().nullable(),
              }),
            ),
          })
          .nullish(),
      })
      .nullish(),
  });
export type FundedActionSource = z.infer<typeof fundedActionSource>;

/** The slice of `GET /governance-actions/:id/work` the image shows. */
export const actionWorkSource = z.object({
  work: z
    .object({
      totals: z.object({
        commits: z.number().int().nonnegative(),
        pullRequestsMerged: z.number().int().nonnegative(),
        issuesClosed: z.number().int().nonnegative(),
      }),
    })
    .nullable(),
});
export type ActionWorkSource = z.infer<typeof actionWorkSource>;

/** Exactly what the image draws; the content hash covers this and nothing else. */
export type GovernanceActionWorkOg = {
  title: string | null;
  epoch: number | null;
  /** Null when no milestone is published. */
  milestones: { paid: number; paused: number; total: number } | null;
  /** Null when no linked code was read, which is never a zero. */
  code: { commits: number; pullRequests: number; issues: number } | null;
};

/** A milestone that was replaced is counted as the one that took its place. */
function milestoneCounts({ treasury }: FundedActionSource) {
  const contracts = treasury?.distribution?.contracts ?? [];
  const states = (treasury?.tracking?.matches ?? []).flatMap((match) => {
    const contract = contracts.find(
      ({ id, instance }) =>
        id === match.projectId && (!instance || instance === match.instanceId),
    );
    // One milestone that pays in two assets is listed twice.
    return [
      ...new Map(
        (contract?.milestones ?? []).map((each) => [each.position, each.state]),
      ).values(),
    ].filter((state) => state !== 'replaced');
  });
  if (!states.length) return null;
  const count = (wanted: string) =>
    states.filter((state) => state === wanted).length;
  return {
    paid: count('paid'),
    paused: count('paused'),
    total: states.length,
  };
}

export function governanceActionWorkOg(
  record: FundedActionSource,
  { work }: ActionWorkSource,
): GovernanceActionWorkOg {
  return {
    title: record.anchor?.state === 'unreachable' ? null : record.title,
    epoch: record.lifecycle.enactment?.epoch ?? null,
    milestones: milestoneCounts(record),
    code: work && {
      commits: work.totals.commits,
      pullRequests: work.totals.pullRequestsMerged,
      issues: work.totals.issuesClosed,
    },
  };
}

export function renderGovernanceActionWork(
  { title: name, epoch, milestones, code }: GovernanceActionWorkOg,
  locale: OgLocale = OG_DEFAULT_LOCALE,
) {
  const t = ogText(locale);
  const count = (value: number) => countValue(value, locale);
  const figures: OgFigure[] = [];
  if (milestones)
    figures.push({
      label: t('work.milestonesPaid'),
      value: t('work.paidOf', {
        paid: count(milestones.paid),
        total: count(milestones.total),
      }),
      note: milestones.paused
        ? t('work.paused', { count: count(milestones.paused) })
        : null,
    });
  if (code)
    figures.push(
      { label: t('work.commits'), value: count(code.commits) },
      { label: t('work.pullRequests'), value: count(code.pullRequests) },
      { label: t('work.issues'), value: count(code.issues) },
    );
  return ogFrame({
    section: t('work'),
    children: [
      statusChip(t('action.status.enacted'), 'ok'),
      title(
        name?.trim() || t('action'),
        [
          t('action.type.treasury-withdrawal'),
          epoch === null
            ? null
            : t('action.epoch.enacted', { epoch: epochValue(epoch) }),
        ]
          .filter(Boolean)
          .join(' · '),
      ),
      spacer(),
      row(...figures.map(figureSlot)),
    ],
  });
}

/** Where the worker reads funded actions and their work: the backend API. */
export type FundedActionReader = {
  record(id: string): Promise<FundedActionSource | null>;
  work(id: string): Promise<ActionWorkSource | null>;
  /** Every enacted treasury withdrawal. */
  ids(): Promise<string[]>;
};

export function backendFundedActionReader(
  base = () => process.env.OG_SOURCE_API_URL,
  fetcher: typeof fetch = fetch,
): FundedActionReader {
  const get = sourceApi(base, fetcher);
  const path = (id: string) => `/governance-actions/${encodeURIComponent(id)}`;
  return {
    async record(id) {
      const body = await get(path(id));
      if (body === null) return null;
      const record = fundedActionSource.parse(body);
      // Another spelling of the id would store a second image for one action.
      return record.id === id ? record : null;
    },
    async work(id) {
      const body = await get(`${path(id)}/work`);
      return body === null ? null : actionWorkSource.parse(body);
    },
    ids: () => allActionIds(get, '&status=enacted&type=treasury-withdrawal'),
  };
}

export function governanceActionWorkType(
  reader: FundedActionReader = backendFundedActionReader(),
) {
  return defineOgType<GovernanceActionWorkOg>({
    type: GOVERNANCE_ACTION_WORK_OG,
    async source(id) {
      const record = await reader.record(id);
      if (record?.status !== 'enacted' || record.type !== 'treasury-withdrawal')
        return null;
      const work = await reader.work(id);
      return work && (() => governanceActionWorkOg(record, work));
    },
    hashInput: (data) => data,
    cadence: {
      throttleMs: GOVERNANCE_ACTION_WORK_OG_THROTTLE_MS,
      // After the daily reading of GitHub (04:20). Work goes on, so never frozen.
      sweep: { pattern: '40 5 * * *', ids: () => reader.ids() },
    },
    backfillIds: () => reader.ids(),
    render: renderGovernanceActionWork,
  });
}
