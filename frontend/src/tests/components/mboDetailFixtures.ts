import { mboDetailFixture } from '../../../scripts/mbo-detail-fixture.mjs';
import {
  mboBudgetRecordsPath,
  mboGroupDetailSchema,
  type MboGroupDetail,
  type MboOwnWorkRecord,
} from '@/lib/mboGroupDetail';

// Fictional test data only: invented names and figures, never seeded anywhere.
const source = {
  url: 'https://records.example.org/award-1',
  readAt: '2026-11-19',
  note: 'Test evidence.',
};
export const ownWorkRecord: MboOwnWorkRecord = {
  id: 'test-award-1',
  kind: 'award',
  title: 'Test node tooling',
  awarded: {
    availability: 'measured',
    value: 100000,
    unit: 'ADA',
    source: {
      name: 'Test chain reader',
      url: 'https://chain.example.org/tx/1',
      readAt: '2026-11-19',
    },
    mark: 'verified',
    note: 'Test award.',
  },
  paid: { availability: 'not published', reason: 'No payment is published.' },
  reportedFigures: {
    awarded: {
      availability: 'reported',
      value: 99000,
      unit: 'ADA',
      source: {
        name: 'Test team report',
        url: 'https://team.example.org/report',
        readAt: '2026-11-18',
      },
      mark: 'reported',
      note: 'Team report.',
    },
  },
  attribution: {
    origin: { status: 'known', id: 'cardano-treasury', source },
    approvalProcess: { status: 'known', id: 'intersect-budget', source },
    administrator: {
      status: 'not-applicable',
      reason: 'Direct treasury award.',
      source,
    },
    recipient: { status: 'unresolved', reason: 'Mapping under review.' },
  },
  statusEvidence: { mark: 'reported', note: 'In delivery (reported).' },
  evidence: [
    { url: 'https://records.example.org/award-1', readAt: '2026-11-19' },
  ],
  recordHref: '/cardano-governance-proposals/test-award-1',
};

export const detail = (slug: string): MboGroupDetail =>
  mboGroupDetailSchema.parse(mboDetailFixture(slug));
/** The API's answer for a group with `?cycle=` in the address. */
export const detailFor = (slug: string, cycle: string): MboGroupDetail =>
  mboGroupDetailSchema.parse(mboDetailFixture(slug, cycle));

/**
 * The API's answer selecting one fictional published cycle, as `?cycle=` with
 * `requested` would get it: Intersect's newest cycle renamed, for figure tests.
 */
export function detailSelecting(
  slug: string,
  cycle: { slug: string; label: string },
  requested: string = cycle.slug,
): MboGroupDetail {
  const base = detail(slug);
  const template = detail('intersect').process;
  if (
    template.status !== 'published' ||
    (base.process.status !== 'published' &&
      base.process.status !== 'dates-unconfirmed')
  )
    throw new Error(`${slug} has no funding process to select from`);
  return mboGroupDetailSchema.parse({
    ...base,
    correction: {
      corrected: requested !== cycle.slug,
      requestedCycle: requested,
      cycle: cycle.slug,
    },
    process: {
      ...base.process,
      status: 'published',
      cycles: [{ ...template.cycles[0], ...cycle }],
      defaultCycle: cycle.slug,
      selectedCycle: cycle.slug,
      budgetRecords: mboBudgetRecordsPath(slug, cycle.slug),
    },
  });
}

/** A recipient-only entry with no process, no logo and one own-work record. */
export function recipientDetail(): MboGroupDetail {
  const base = detail('amaru');
  if (base.identity.variant !== 'standalone') throw new Error('fixture');
  return {
    ...base,
    identity: {
      ...base.identity,
      slug: 'test-cooperative',
      name: 'Test Cooperative',
      logo: null,
      description: 'A fictional team used only in tests.',
      officialSite: {
        url: 'https://coop.example.org/',
        host: 'coop.example.org',
      },
    },
    fundingRoles: {
      recipient: { status: 'confirmed', evidence: [source] },
      administrator: { status: 'none', evidence: [source] },
    },
    relationships: [],
    process: { status: 'no-process', reason: 'A recipient only.' },
    ownWork: {
      status: 'records',
      records: [ownWorkRecord],
      coverage: 'Test coverage: incomplete.',
    },
  };
}
