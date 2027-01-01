import { z } from 'zod';
import {
  adaValue,
  countValue,
  epochValue,
  figureSlot,
  ogFrame,
  row,
  spacer,
  statusChip,
  tallyPercent,
  thresholdBar,
  title,
  turnoutBar,
  type OgTone,
} from '../kit';
import { ogText, voteLabels } from '../og-text';
import { defineOgType } from '../og-type';
import {
  BUDGET_PROPOSAL_OG_THROTTLE_MS,
  OG_DEFAULT_LOCALE,
  type OgLocale,
} from '../queue';
import {
  governanceActionOg,
  governanceActionSource,
  hasTally,
  allActionIds,
  liveActionIds,
  sourceApi,
  type ActionStatus,
  type GovernanceActionBar,
} from './governance-action';

/**
 * Budget proposal preview images (#796), drawn to the Penpot boards
 * "OG — Budget proposal — open" and "— enacted" (#790): status chip, title
 * with the amount requested (and the withdrawal epoch once enacted), one
 * threshold bar per voting body and the DRep stake turnout. Only a proposal
 * tied to an on-chain treasury action has a ballot to show; any other keeps
 * the branded card. Figures come from the same public records the page reads.
 *
 * A payment made before governance (#937) had no ballot. Its image says what
 * was paid, from which pot and that genesis keys approved it.
 */

export const BUDGET_PROPOSAL_OG = 'budget-proposal';

/** Chip colour by status; the words are in `../messages`. */
const TONE: Record<ActionStatus, OgTone> = {
  voting: 'warn',
  ratified: 'ok',
  enacted: 'ok',
  expired: 'bad',
  dropped: 'bad',
};
/**
 * Enacted, expired and dropped never change again: rendered once, then
 * frozen. Ratified is not final here: enactment adds the withdrawal epoch.
 */
const TERMINAL: ReadonlySet<ActionStatus> = new Set([
  'enacted',
  'expired',
  'dropped',
]);
/** Three bars fit the 1072px row at the board's 331px width. */
const BAR_WIDTH = 331;

const figure = z
  .object({
    availability: z.string(),
    value: z.number().finite().nonnegative().optional(),
  })
  .nullish();
const linkedAction = z.object({ id: z.string() }).passthrough();
const mirWithdrawal = z.object({
  pot: z.enum(['treasury', 'reserves']),
  kind: z.enum(['transfer', 'round']),
  epoch: z.number().int().positive(),
  paid: z.string().regex(/^\d+$/),
  recipients: z.object({ count: z.number().int().positive() }).nullable(),
});

/** The slice of `GET /actions-proposals/records/:id` the image needs. */
export const budgetProposalSource = z.object({
  record: z.object({
    id: z.string(),
    title: z.string().nullish(),
    requested: figure,
    // A bare action, or `{ availability: 'imported', action }`; anything else
    // (`not published`, `unavailable`) has no ballot to show.
    action: z.unknown().nullish(),
    mirWithdrawal: mirWithdrawal.nullish(),
    paymentLabel: z.object({ purpose: z.string().nullable() }).nullish(),
  }),
});
export type BudgetProposalSource = z.infer<typeof budgetProposalSource>;

const lovelace = z.string().regex(/^\d+$/).nullish();
/** The governance action record, with the DRep stake cast for turnout. */
export const budgetActionSource = governanceActionSource.extend({
  votes: governanceActionSource.shape.votes.extend({
    cast: z
      .array(
        z.object({
          body: z.string(),
          yesStakeLovelace: lovelace,
          noStakeLovelace: lovelace,
          abstainStakeLovelace: lovelace,
          didNotVoteStakeLovelace: lovelace,
        }),
      )
      .optional(),
  }),
});
export type BudgetActionSource = z.infer<typeof budgetActionSource>;

export type BudgetProposalTurnout = {
  /** Share of active DRep stake that voted, rounded to the printed decimal. */
  percentage: number;
  /** Stake that voted, formatted as printed: `₳ 16.9B`. */
  stakeVoted: string;
};

/** Exactly what the image draws; the content hash covers this and nothing else. */
export type BudgetProposalOg = {
  title: string | null;
  /** Whole ADA requested, when the proposal reports or measures it. */
  requestedAda: number | null;
  status: ActionStatus;
  /** Epoch the treasury paid out; only once enacted. */
  withdrawnEpoch: number | null;
  bars: GovernanceActionBar[];
  turnout: BudgetProposalTurnout | null;
};

/** What the image of a payment made before governance draws. */
export type MirWithdrawalOg = {
  pot: 'treasury' | 'reserves';
  name: 'transfer' | 'round' | 'presale';
  /** Null until somebody has checked what the payment was for. */
  purpose: string | null;
  epoch: number;
  /** Whole ADA, rounded down. */
  paidAda: number;
  /** Null when nobody found who was paid. */
  wallets: number | null;
};

/** The linked action's id, when the proposal record carries an imported one. */
export function linkedActionId(action: unknown): string | null {
  // Any other availability (`not published`, `unavailable`) is not a link.
  const candidate =
    action && typeof action === 'object' && 'availability' in action
      ? action.availability === 'imported' && 'action' in action
        ? action.action
        : null
      : action;
  const parsed = linkedAction.safeParse(candidate);
  return parsed.success ? parsed.data.id : null;
}

const toBig = (value: string | null | undefined) =>
  value ? BigInt(value) : BigInt(0);

/**
 * DRep stake turnout: stake that voted Yes, No or Abstain over that plus the
 * active stake that did not vote. Null when the stake split is unknown.
 */
export function drepTurnout(
  action: BudgetActionSource,
  locale: OgLocale = OG_DEFAULT_LOCALE,
): BudgetProposalTurnout | null {
  const drep = action.votes.cast?.find((entry) => entry.body === 'drep');
  if (!drep || !drep.yesStakeLovelace || !drep.didNotVoteStakeLovelace)
    return null;
  const voted =
    toBig(drep.yesStakeLovelace) +
    toBig(drep.noStakeLovelace) +
    toBig(drep.abstainStakeLovelace);
  const active = voted + toBig(drep.didNotVoteStakeLovelace);
  if (active === BigInt(0)) return null;
  // Per mille in integers, so a 45-quadrillion lovelace sum keeps its precision.
  const perMille = Number((voted * BigInt(1000) + active / BigInt(2)) / active);
  return {
    percentage: perMille / 10,
    stakeVoted: adaValue(
      Number(voted / BigInt(1_000_000)),
      locale,
      'short',
      'headline',
    ),
  };
}

/** The figure model from the proposal record and its linked action. */
export function budgetProposalOg(
  proposal: BudgetProposalSource['record'],
  action: BudgetActionSource,
  locale: OgLocale = OG_DEFAULT_LOCALE,
): BudgetProposalOg {
  const requested =
    proposal.requested &&
    ['measured', 'reported'].includes(proposal.requested.availability) &&
    proposal.requested.value !== undefined
      ? Math.round(proposal.requested.value)
      : null;
  return {
    title: proposal.title?.trim() || null,
    requestedAda: requested,
    status: action.status,
    withdrawnEpoch:
      action.status === 'enacted'
        ? (action.lifecycle.enactment?.epoch ?? null)
        : null,
    // A body that does not vote on treasury withdrawals has no bar here.
    bars: governanceActionOg(action, locale).bars.filter(
      (bar) => !bar.doesNotVote,
    ),
    turnout: drepTurnout(action, locale),
  };
}

export function mirWithdrawalOg({
  mirWithdrawal: withdrawal,
  paymentLabel,
}: BudgetProposalSource['record']): MirWithdrawalOg | null {
  if (!withdrawal) return null;
  const { pot, kind, epoch, paid, recipients } = withdrawal;
  return {
    pot,
    // The six payments of October 2021 are no transfer to one wallet.
    name: pot === 'reserves' && kind === 'transfer' ? 'presale' : kind,
    purpose: paymentLabel?.purpose ?? null,
    epoch,
    paidAda: Number(BigInt(paid) / BigInt(1_000_000)),
    wallets: recipients?.count ?? null,
  };
}

export function renderMirWithdrawal(
  data: MirWithdrawalOg,
  locale: OgLocale = OG_DEFAULT_LOCALE,
) {
  const t = ogText(locale);
  const epoch = epochValue(data.epoch);
  return ogFrame({
    section: t('withdrawal'),
    children: [
      statusChip(t(`withdrawal.pot.${data.pot}`), 'info'),
      title(
        data.purpose ?? t(`withdrawal.name.${data.name}`, { epoch }),
        t('withdrawal.approved'),
      ),
      spacer(),
      row(
        figureSlot({
          label: t('withdrawal.paid'),
          value: `₳\u00a0${countValue(data.paidAda, locale)}`,
          note: t('epoch', { epoch }),
        }),
        figureSlot({
          label: t('withdrawal.wallets'),
          value: data.wallets === null ? '—' : countValue(data.wallets, locale),
        }),
      ),
    ],
  });
}

export function renderBudgetProposal(
  data: BudgetProposalOg,
  locale: OgLocale = OG_DEFAULT_LOCALE,
) {
  const t = ogText(locale);
  const subtitle = [
    data.requestedAda === null
      ? null
      : t('budget.requested', {
          amount: `₳\u00a0${countValue(data.requestedAda, locale)}`,
        }),
    data.withdrawnEpoch === null
      ? null
      : t('budget.withdrawn', { epoch: data.withdrawnEpoch }),
  ]
    .filter(Boolean)
    .join(' · ');
  return ogFrame({
    section: t('budget'),
    children: [
      statusChip(
        t(
          data.status === 'voting'
            ? 'budget.status.voting'
            : `action.status.${data.status}`,
        ),
        TONE[data.status],
      ),
      title(data.title || t('budget'), subtitle || null),
      spacer(),
      row(
        ...data.bars.map((bar) =>
          thresholdBar({
            label: t(`body.${bar.body}`),
            yesPercentage: bar.yesPercentage,
            threshold: bar.threshold,
            passing: bar.passing,
            figure: bar.figure ?? undefined,
            locale,
            labels: voteLabels(t),
            width: BAR_WIDTH,
          }),
        ),
        data.turnout
          ? turnoutBar({
              label: t('turnout'),
              count: data.turnout.percentage,
              eligible: 100,
              unit: '',
              figure: t('turnout.ofActiveStake', {
                share: tallyPercent(data.turnout.percentage, locale),
              }),
              note: t('turnout.stakeVoted', {
                stake: data.turnout.stakeVoted,
              }),
              width: BAR_WIDTH,
            })
          : null,
      ),
    ],
  });
}

/** Where the worker reads public records: the backend API. */
export type BudgetProposalReader = {
  proposal(id: string): Promise<BudgetProposalSource['record'] | null>;
  action(id: string): Promise<BudgetActionSource | null>;
  /** Proposals tied to a live (voting, pending or ratified) action. */
  liveIds(): Promise<string[]>;
  /** Proposals tied to a treasury action of any status, for the backfill. */
  allIds(): Promise<string[]>;
  /** The payments made before governance; none on a network without them. */
  withdrawalIds(): Promise<string[]>;
};

const actionOrigin = z.object({
  origin: z
    .object({
      proposals: z.array(z.object({ id: z.string() })).optional(),
    })
    .nullish(),
});

const WITHDRAWALS = 'mir-withdrawals';
/** A runaway pager stops here: a year has at most two pages. */
const MAX_WITHDRAWAL_PAGES = 10;
const withdrawalGroup = z.object({
  process: z.object({ cycles: z.array(z.object({ slug: z.string() })) }),
});
const withdrawalPage = z.object({
  data: z.array(z.object({ id: z.string() })),
  last_page: z.number().int().nonnegative(),
});

export function backendBudgetProposalReader(
  base = () => process.env.OG_SOURCE_API_URL,
  fetcher: typeof fetch = fetch,
): BudgetProposalReader {
  const get = sourceApi(base, fetcher);
  const actionPath = (id: string) =>
    `/governance-actions/${encodeURIComponent(id)}`;
  return {
    async proposal(id) {
      const body = await get(
        `/actions-proposals/records/${encodeURIComponent(id)}`,
      );
      if (body === null) return null;
      const { record } = budgetProposalSource.parse(body);
      // Another spelling of the id would store a second image for one proposal.
      return record.id === id ? record : null;
    },
    async action(id) {
      const body = await get(actionPath(id));
      return body === null ? null : budgetActionSource.parse(body);
    },
    liveIds: async () => proposalIds(await liveActionIds(get, TREASURY_FILTER)),
    allIds: async () => proposalIds(await allActionIds(get, TREASURY_FILTER)),
    async withdrawalIds() {
      const group = await get(`/funding-groups/${WITHDRAWALS}`);
      if (group === null) return [];
      const ids = new Set<string>();
      for (const { slug } of withdrawalGroup.parse(group).process.cycles)
        for (let page = 1; page <= MAX_WITHDRAWAL_PAGES; page++) {
          const body = await get(
            `/actions-proposals?group=${WITHDRAWALS}&cycle=${encodeURIComponent(slug)}&page=${page}`,
          );
          if (body === null) break;
          const list = withdrawalPage.parse(body);
          for (const { id } of list.data) ids.add(id);
          if (page >= list.last_page) break;
        }
      return [...ids];
    },
  };

  async function proposalIds(actions: string[]) {
    const ids = new Set<string>();
    for (const action of actions) {
      const body = await get(actionPath(action));
      if (body === null) continue;
      for (const proposal of actionOrigin.parse(body).origin?.proposals ?? [])
        ids.add(proposal.id);
    }
    return [...ids];
  }
}

const TREASURY_FILTER = '&type=treasury-withdrawal';

export function budgetProposalType(
  reader: BudgetProposalReader = backendBudgetProposalReader(),
) {
  return defineOgType<BudgetProposalOg | MirWithdrawalOg>({
    type: BUDGET_PROPOSAL_OG,
    async source(id) {
      const proposal = await reader.proposal(id);
      const withdrawal = proposal && mirWithdrawalOg(proposal);
      if (withdrawal) return () => withdrawal;
      const actionId = proposal && linkedActionId(proposal.action);
      if (!proposal || !actionId) return null;
      const action = await reader.action(actionId);
      // Without a tally every bar would be empty: keep the last image.
      if (!action || !hasTally(action)) return null;
      return (locale) => budgetProposalOg(proposal, action, locale);
    },
    hashInput: (data) => data,
    cadence: {
      throttleMs: BUDGET_PROPOSAL_OG_THROTTLE_MS,
      // Open ballots refresh daily; terminal ones are not listed, and frozen.
      // A withdrawal is never frozen: its purpose may be confirmed later.
      sweep: {
        pattern: '20 3 * * *',
        ids: async () => [
          ...(await reader.liveIds()),
          ...(await reader.withdrawalIds()),
        ],
      },
      frozen: (data) => 'status' in data && TERMINAL.has(data.status),
    },
    backfillIds: async () => [
      ...(await reader.allIds()),
      ...(await reader.withdrawalIds()),
    ],
    render: (data, locale) =>
      'status' in data
        ? renderBudgetProposal(data, locale)
        : renderMirWithdrawal(data, locale),
  });
}
