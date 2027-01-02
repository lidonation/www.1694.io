import {
  Controller,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ProviderDeferred } from 'src/blockfrost/request-budget';
import { ProjectApprovals } from 'src/treasury-contracts/project-approvals.service';
import type { ProjectSummary } from 'src/treasury-contracts/tracked-projects.contract';
import { TrackedProjectsService } from 'src/treasury-contracts/tracked-projects.service';
import { type RouteAnswer, type RouteInput, sourceFreshness } from './contract';
import { SiteLinks } from './entity-readers';
import { Input, PublicRoute } from './public-route';
import { unavailable } from './strict-gateway';
import {
  compareTreasuryProjects,
  listTreasuryProjects,
} from './treasury-projects.routes';

/** People store these answers, so an approval that cannot be read fails the whole answer. */
@Injectable()
export class StrictProjectApprovals extends ProjectApprovals {
  protected override wait<T>(work: Promise<T>): Promise<T> {
    return work;
  }

  protected override missing(what: string, error?: unknown): never {
    if (
      error instanceof ProviderDeferred ||
      error instanceof ServiceUnavailableException
    )
      throw error;
    throw unavailable(what, error);
  }
}

@Controller()
export class PublicTreasuryProjectsController {
  constructor(
    private readonly projects: TrackedProjectsService,
    private readonly links: SiteLinks,
  ) {}

  @PublicRoute(listTreasuryProjects)
  async list(
    @Input() input: RouteInput<typeof listTreasuryProjects>,
  ): Promise<RouteAnswer<typeof listTreasuryProjects>> {
    const found = await this.projects.list(input);
    return {
      data: found.data.map((project) => ({
        ...this.summary(project),
        approved: project.approved,
        approvalReason: project.approvalReason,
      })),
      page: {
        number: found.page,
        size: found.pageSize,
        totalItems: found.totalItems,
        totalPages: found.totalPages,
      },
      reason: found.reason,
      freshness: oldestReading(found.contracts),
    };
  }

  @PublicRoute(compareTreasuryProjects)
  async compare(
    @Input() { project }: RouteInput<typeof compareTreasuryProjects>,
  ): Promise<RouteAnswer<typeof compareTreasuryProjects>> {
    const { projects, unknown, reason } = await this.projects.compare(project);
    return {
      data: {
        projects: projects.map((compared) => ({
          ...this.summary(compared),
          milestones:
            compared.milestones?.map(({ claimFrom, ...milestone }) => ({
              ...milestone,
              payableFrom: claimFrom,
            })) ?? null,
          history: compared.history,
          approvals: compared.approvals.map((approval) => ({
            ...approval,
            url: this.links.governanceAction(approval.id),
          })),
          approvalReason: compared.approvalReason,
        })),
        unknown,
        reason,
      },
      freshness: oldestReading(projects),
    };
  }

  private summary({ vendor, ...project }: ProjectSummary) {
    return {
      ...project,
      vendor: vendor && { ...vendor, url: this.links.entity(vendor.slug) },
    };
  }
}

/** An answer is as old as its oldest part. */
const oldestReading = (parts: readonly Pick<ProjectSummary, 'reading'>[]) =>
  sourceFreshness(
    parts.flatMap(({ reading }) => reading.readAt ?? []).sort()[0] ?? null,
  );
