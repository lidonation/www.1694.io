import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { readingOf, readingReason } from './contract-figures';
import {
  CONTRACT_MATCHED,
  NOT_MATCHED,
  NOT_READ,
  ProjectApprovals,
} from './project-approvals.service';
import {
  filterProjects,
  projectHistory,
  projectMilestones,
  projectSummary,
  trackedContract,
  withKeys,
} from './tracked-projects';
import type {
  ListedProject,
  ListProjectsQuery,
  ProjectComparison,
  ProjectList,
} from './tracked-projects.contract';
import {
  currentSlug,
  readTrackedProjects,
  type TrackedProject,
  type TrackedRecord,
} from './tracked-projects.reader';

/** Why there is no project at all. Null while tracking runs here. */
const offReason = (record: TrackedRecord) =>
  record.tracked
    ? null
    : readingReason({ state: 'off', readAt: null, block: null });

/** Why no action approved a project by itself. Null when one did. */
const unmatchedReason = ({ actions, contractMatched }: TrackedProject) => {
  if (actions.length) return null;
  return contractMatched ? CONTRACT_MATCHED : NOT_MATCHED;
};

/** The tracked treasury projects, to find and to compare (#942). */
@Injectable()
export class TrackedProjectsService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly approvals: ProjectApprovals,
  ) {}

  async compare(keys: readonly string[]): Promise<ProjectComparison> {
    const record = await readTrackedProjects(this.db, keys);
    const reason = offReason(record);
    if (reason) return { reason, projects: [], unknown: [] };
    const found = new Map(
      withKeys(record.projects).map(({ project, key }) => [key, project]),
    );
    const asked = keys.flatMap((key) => {
      const project = found.get(key);
      return project ? [{ key, project }] : [];
    });
    const approvals = await this.approvals.approvals(
      asked.flatMap(({ project }) => project.actions.map(({ ref }) => ref)),
    );
    return {
      reason,
      projects: asked.map(({ key, project }) => {
        const summary = projectSummary(record, project, key);
        return {
          ...summary,
          milestones: summary.figures && projectMilestones(project),
          history: summary.figures && projectHistory(project),
          approvals: project.actions.map(({ ref, otherProjects }) => ({
            ...approvals.get(ref),
            otherProjects,
          })),
          approvalReason: unmatchedReason(project),
        };
      }),
      unknown: keys.filter((key) => !found.has(key)),
    };
  }

  async list({
    page,
    pageSize,
    vendor,
    ...filters
  }: ListProjectsQuery): Promise<ProjectList> {
    const [record, slug] = await Promise.all([
      readTrackedProjects(this.db),
      vendor && vendor !== 'unknown' ? currentSlug(this.db, vendor) : vendor,
    ]);
    const refs = record.projects.flatMap((p) => p.actions.map((a) => a.ref));
    const enacted = refs.length
      ? await this.approvals.enactments([...new Set(refs)])
      : null;
    const rows = withKeys(record.projects).map(({ project, key }) => ({
      ...projectSummary(record, project, key),
      ...approvedOf(project, enacted),
    }));
    // A vendor nobody knows has no projects, which is not the same as every vendor.
    const matching =
      vendor && slug === null
        ? []
        : filterProjects(rows, { ...filters, vendor: slug ?? null });
    return {
      reason: offReason(record),
      data: matching.slice((page - 1) * pageSize, page * pageSize),
      page,
      pageSize,
      totalItems: matching.length,
      totalPages: Math.ceil(matching.length / pageSize),
      vendors: vendorsOf(rows),
      contracts: record.contracts.map(({ instanceId }) => {
        const reading = readingOf(record, instanceId);
        return {
          ...trackedContract(record, instanceId),
          reading,
          reason: readingReason(reading),
        };
      }),
    };
  }
}

/** The first enactment of a project's actions. It takes all of them to know which that is. */
function approvedOf(
  project: TrackedProject,
  enacted: Awaited<ReturnType<ProjectApprovals['enactments']>> | null,
): Pick<ListedProject, 'approved' | 'approvalReason'> {
  const unmatched = unmatchedReason(project);
  if (unmatched) return { approved: null, approvalReason: unmatched };
  const points = project.actions.map(({ ref }) => enacted?.value?.get(ref));
  if (points.includes(undefined))
    return { approved: null, approvalReason: enacted?.reason ?? NOT_READ };
  return {
    approved: points.reduce((a, b) => (b.epoch < a.epoch ? b : a)),
    approvalReason: null,
  };
}

const vendorsOf = (rows: readonly ListedProject[]): ProjectList['vendors'] =>
  [
    ...new Map(
      rows.flatMap(({ vendor }) =>
        vendor ? [[vendor.slug, vendor] as const] : [],
      ),
    ).values(),
  ].sort((a, b) => a.name.localeCompare(b.name, 'en'));
