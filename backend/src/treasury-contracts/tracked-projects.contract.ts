import { z } from 'zod';
import { pageNumber, pageSize } from '../common/validation';
import { KINDS_OF_WORK, type KindOfWork } from '../kinds-of-work/kinds-of-work';
import type { BodyVotes } from '../governance-actions/action-facts';
import type { EpochPoint } from '../governance-actions/governance-action-record.types';
import type { Reading } from './contract-figures';
import type { TreasuryMilestoneState } from './treasury-record.reader';

export const MAX_COMPARED = 4;
export const PROJECTS_PAGE_SIZE = 50;

const noNull = (text: string) => !text.includes('\0');
const NULL_REFUSED = 'Must not hold a null character';
const plainText = (max: number) =>
  z.string().trim().max(max).refine(noNull, NULL_REFUSED);

const key = z.string().min(1).max(300).refine(noNull, NULL_REFUSED);
/** One `project=` for each. A repeated one counts once, so it never uses up a place. */
export const comparedKeys = z
  .union([z.array(key), key], { error: 'Name one to four projects' })
  .transform((keys) => [...new Set([keys].flat())])
  .refine((keys) => keys.length <= MAX_COMPARED, {
    message: 'You can compare up to four projects',
  });

export const compareProjectsSchema = z.object({ project: comparedKeys });
export type CompareProjectsQuery = z.infer<typeof compareProjectsSchema>;

export const PROJECT_SORTS = [
  'approved',
  'name',
  'set-aside',
  'paid',
  'next-claim',
  'paused',
  'cancelled',
] as const;

/** The settings of the explorer (spec 939), which both APIs take. */
export const projectFilters = {
  q: plainText(512).default(''),
  kind: z.enum([...KINDS_OF_WORK, 'unreviewed']).optional(),
  vendor: plainText(200).min(1).optional(),
  contract: z
    .string()
    .regex(/^[a-f0-9]{8}$/, 'Use the first 8 characters of the contract ID')
    .optional(),
  state: z
    .enum(['paid', 'scheduled', 'ready', 'paused', 'cancelled'])
    .optional(),
  sort: z.enum(PROJECT_SORTS).default('approved'),
  dir: z.enum(['asc', 'desc']).optional(),
  currency: z.enum(['ADA', 'USDCx', 'USDM']).default('ADA'),
};

export const listProjectsSchema = z.object({
  ...projectFilters,
  page: pageNumber(1),
  pageSize: pageSize(PROJECTS_PAGE_SIZE),
});
export type ListProjectsQuery = z.infer<typeof listProjectsSchema>;

/** An exact decimal amount in its own currency. Nothing is converted or added up. */
export interface ProjectAmount {
  amount: string;
  unit: string;
}

/** One currency of a project. `setAside` is the other four together. */
export interface ProjectTotal {
  unit: string;
  setAside: string;
  paid: string;
  scheduled: string;
  paused: string;
  cancelled: string;
}

export interface ProjectFigures {
  /** Ada is not here when it only comes along with a stablecoin payment. */
  paysIn: string[];
  totals: ProjectTotal[];
  /** Milestones, not rows. `ready` ones are also in `scheduled`. */
  milestones: Record<TreasuryMilestoneState | 'ready', number>;
  /** From when milestones can be claimed. */
  dates: {
    /** The earliest of all. */
    first: string | null;
    /** The earliest scheduled one, also when its date has passed. */
    next: string | null;
    /** The latest that is not cancelled or replaced. */
    last: string | null;
  };
}

export interface ProjectContract {
  /** The first 8 characters of `instanceId`, as in a project's `key`. */
  key: string;
  instanceId: string;
  name: string | null;
}

export interface ProjectSummary {
  /** Names the project in a comparison. Null when it has no ID of its own. */
  key: string | null;
  projectId: string | null;
  title: string | null;
  contract: ProjectContract;
  /** Null until a person has reviewed one (#940). */
  vendor: { slug: string; name: string } | null;
  /** Null until a person has confirmed one (#941). */
  kindOfWork: KindOfWork | null;
  reading: Reading;
  /** Null while the figures cannot be shown; `reason` says why. */
  figures: ProjectFigures | null;
  reason: string | null;
}

export interface ListedProject extends ProjectSummary {
  /** The first enactment of its actions. */
  approved: EpochPoint | null;
  approvalReason: string | null;
}

export interface ProjectList {
  /** Why there is nothing to list. Null while tracking runs here. */
  reason: string | null;
  data: ListedProject[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  /** What the filters can choose from, whatever is filtered now. */
  vendors: { slug: string; name: string }[];
  contracts: (ProjectContract & { reading: Reading; reason: string | null })[];
}

export interface ProjectMilestone {
  /** Counted from 1, and never used again in the project. */
  position: number;
  label: string | null;
  state: TreasuryMilestoneState;
  claimFrom: string;
  /** When it got its state, and the transaction that gave it. */
  changedAt: string;
  txHash: string;
  amounts: ProjectAmount[];
}

export interface ProjectEvent {
  event: 'paused' | 'resumed' | 'changed' | 'cancelled';
  at: string;
  txHash: string;
  /** Null when the record has no amount for it. */
  amounts: ProjectAmount[] | null;
}

export interface ProjectApproval {
  /** CIP-129 ID of the governance action. */
  id: string;
  title: string | null;
  enacted: EpochPoint | null;
  /** What the action approved, which is not the project's amount. */
  approvedLovelace: string | null;
  /** How many other projects it pays for. */
  otherProjects: number;
  /** Why the three facts above it are missing. */
  reason: string | null;
  votes: BodyVotes[] | null;
  votesReason: string | null;
}

export interface ComparedProject extends ProjectSummary {
  milestones: ProjectMilestone[] | null;
  /** Oldest first. */
  history: ProjectEvent[] | null;
  approvals: ProjectApproval[];
  approvalReason: string | null;
}

export interface ProjectComparison {
  /** Why there is nothing to compare. Null while tracking runs here. */
  reason: string | null;
  /** In the order asked. */
  projects: ComparedProject[];
  /** Asked for and not in the record, as written in the request. */
  unknown: string[];
}
