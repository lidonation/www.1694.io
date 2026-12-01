import { HttpService } from '@nestjs/axios';
import {
  BadGatewayException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { catchError, firstValueFrom } from 'rxjs';
import type {
  ProposalCommentInput,
  ProxiedRecordInput,
} from './actions-proposals.schemas';

type UpstreamError = {
  response?: {
    status?: number;
    data?: unknown;
  };
  code?: string;
  message?: string;
};

@Injectable()
export class ActionsProposalsService {
  private readonly BASE_URL: string;
  private readonly CX_BASE_URL: string;

  constructor(
    private configService: ConfigService,
    private httpService: HttpService,
  ) {
    this.BASE_URL = this.configService.get<string>('PDF_BASE_URL') || '';
    this.CX_BASE_URL = this.configService.get<string>('METRICS_BASE_URL') || '';
  }

  private readonly logger = new Logger(ActionsProposalsService.name);

  private formatLogDetail(value: unknown): string {
    try {
      const detail = typeof value === 'string' ? value : JSON.stringify(value);
      return (detail || '[unavailable]').slice(0, 500);
    } catch {
      return '[unserializable]';
    }
  }

  private mapUpstreamError(error: unknown, context: string): never {
    const upstreamError: UpstreamError =
      typeof error === 'object' && error !== null ? error : {};
    const status = upstreamError.response?.status;
    const upstreamBody = upstreamError.response?.data;
    this.logger.error(
      `${context} upstream=${this.BASE_URL || '(PDF_BASE_URL unset)'} status=${status ?? upstreamError.code ?? 'no-response'} detail=${this.formatLogDetail(upstreamBody ?? upstreamError.message ?? error)}`,
    );
    if (status === 404) throw new NotFoundException(`${context} not found`);
    if (typeof status === 'number')
      throw new BadGatewayException(`${context} upstream error`);
    throw new ServiceUnavailableException(`${context} unavailable`);
  }
  async findAll({
    page = 1,
    pageSize = 12,
    search = '',
    sortBy = 'updatedAt',
    sortOrder = 'desc',
    category = [],
    committee = [],
  }: {
    page?: number;
    pageSize?: number;
    search?: string;
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
    category?: string | string[];
    committee?: string | string[];
  }): Promise<any> {
    try {
      let backendSortField = 'updatedAt';
      switch (sortBy) {
        case 'budget':
          backendSortField = 'adaAmount';
          break;
        case 'alphabetical':
          backendSortField = 'proposalName';
          break;
        case 'lastModified':
          backendSortField = 'updatedAt';
          break;
        case 'conversationRate':
          backendSortField = 'commentsCount';
          break;
        default:
          backendSortField = 'updatedAt';
      }

      if (!this.CX_BASE_URL)
        throw new ServiceUnavailableException(
          'Budget proposals upstream is not configured (METRICS_BASE_URL unset)',
        );
      const url = `${this.CX_BASE_URL}/cardano/budget-proposals`;
      const sanitizedSearch = search ? search.replace(/'/g, "''") : '';

      const params: any = {
        s: sanitizedSearch,
        page,
        limit: pageSize,
        sortBy: backendSortField,
        sortOrder,
        category,
        committee,
      };
      const { data } = await firstValueFrom(
        this.httpService.get(url, { params }).pipe(
          catchError((error) => {
            console.error(
              'Error fetching filtered proposals:',
              error?.response?.data || error,
            );
            throw error;
          }),
        ),
      );

      return data;
    } catch (error) {
      console.error(
        'Error fetching proposals:',
        error?.response?.data || error,
      );
      throw error;
    }
  }
  async getDatasetFreshness(thresholdDays = 90): Promise<{
    newestUpdatedAt: string | null;
    ageDays: number | null;
    stale: boolean;
    thresholdDays: number;
  }> {
    if (!this.CX_BASE_URL)
      throw new ServiceUnavailableException(
        'Budget proposals upstream is not configured (METRICS_BASE_URL unset)',
      );
    const url = `${this.CX_BASE_URL}/cardano/budget-proposals`;
    try {
      const { data } = await firstValueFrom(
        this.httpService.get(url, {
          params: { page: 1, limit: 1, sortBy: 'updatedAt', sortOrder: 'desc' },
        }),
      );
      const rows = Array.isArray(data?.data) ? data.data : [];
      const newestUpdatedAt: string | null =
        rows.length > 0 && rows[0]?.updatedAt
          ? String(rows[0].updatedAt)
          : null;
      if (!newestUpdatedAt)
        return { newestUpdatedAt, ageDays: null, stale: true, thresholdDays };
      const ageMs = Date.now() - new Date(newestUpdatedAt).getTime();
      if (!Number.isFinite(ageMs))
        return {
          newestUpdatedAt: null,
          ageDays: null,
          stale: true,
          thresholdDays,
        };
      const ageDays = Math.max(0, Math.floor(ageMs / 86400000));
      return {
        newestUpdatedAt,
        ageDays,
        stale: ageMs > thresholdDays * 86400000,
        thresholdDays,
      };
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      throw new ServiceUnavailableException(
        'Budget proposals upstream unavailable',
      );
    }
  }
  async findOne(id: string): Promise<any> {
    try {
      const url = `${this.BASE_URL}/bds/${id}`;
      const { data } = await firstValueFrom(
        this.httpService
          .get(url, {
            params: {
              'populate[0]': 'creator',
              'populate[1]': 'bd_costing.preferred_currency',
              'populate[2]': 'bd_proposal_detail.contract_type_name',
              'populate[3]': 'bd_further_information.proposal_links',
              'populate[4]': 'bd_psapb.type_name',
              'populate[5]': 'bd_psapb.roadmap_name',
              'populate[6]': 'bd_psapb.committee_name',
              'populate[7]': 'bd_proposal_ownership.be_country',
            },
          })
          .pipe(
            catchError((error) => {
              this.mapUpstreamError(error, `Proposal ${id}`);
            }),
          ),
      );
      return data;
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadGatewayException ||
        error instanceof ServiceUnavailableException
      )
        throw error;
      this.mapUpstreamError(error, `Proposal ${id}`);
    }
  }

  async findComments(id: string): Promise<any> {
    try {
      const url = `${this.BASE_URL}/comments`;
      const { data } = await firstValueFrom(
        this.httpService
          .get(url, {
            params: {
              'filters[$and][0][bd_proposal_id]': id,
              'sort[createdAt]': 'desc',
              'pagination[page]': 1,
              'pagination[pageSize]': 25,
              'populate[comments_reports][populate][reporter][fields][0]':
                'username',
              'populate[comments_reports][populate][maintainer][fields][0]':
                'username',
            },
          })
          .pipe(
            catchError((error) => {
              this.mapUpstreamError(error, `Comments for proposal ${id}`);
            }),
          ),
      );
      return data;
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadGatewayException ||
        error instanceof ServiceUnavailableException
      )
        throw error;
      this.mapUpstreamError(error, `Comments for proposal ${id}`);
    }
  }

  createComment(commentData: ProposalCommentInput, authorization: string) {
    return this.relayWrite('comments', commentData, authorization);
  }

  async findPoll(id: string): Promise<any> {
    try {
      const url = `${this.BASE_URL}/bd-polls`;
      const { data } = await firstValueFrom(
        this.httpService
          .get(url, {
            params: {
              'filters[$and][0][bd_proposal_id][$eq]': id,
              'filters[$and][1][is_poll_active]': true,
              'pagination[page]': 1,
              'pagination[pageSize]': 1,
              'sort[createdAt]': 'desc',
            },
          })
          .pipe(
            catchError((error) => {
              this.mapUpstreamError(error, `Poll for proposal ${id}`);
            }),
          ),
      );
      return data;
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadGatewayException ||
        error instanceof ServiceUnavailableException
      )
        throw error;
      this.mapUpstreamError(error, `Poll for proposal ${id}`);
    }
  }

  createVote(voteData: ProxiedRecordInput, authorization: string) {
    return this.relayWrite('bd-poll-votes', voteData, authorization);
  }

  private async relayWrite(
    resource: 'comments' | 'bd-poll-votes',
    payload: ProxiedRecordInput,
    authorization: string,
  ): Promise<unknown> {
    try {
      const { data } = await firstValueFrom(
        this.httpService.post<unknown>(
          `${this.BASE_URL}/${resource}`,
          payload,
          {
            headers: {
              'Content-Type': 'application/json',
              Authorization: authorization,
            },
          },
        ),
      );
      return data;
    } catch (error) {
      const status = (error as UpstreamError | null)?.response?.status;
      // Axios errors can contain credentials and user content, even in messages.
      this.logger.error(
        `GovTool ${resource} write failed: status=${typeof status === 'number' ? status : 'no-response'}`,
      );
      if (status === 400 || status === 401 || status === 403) {
        throw new HttpException('GovTool rejected the request', status);
      }
      if (typeof status === 'number') {
        throw new BadGatewayException('GovTool write failed');
      }
      throw new ServiceUnavailableException('GovTool is unavailable');
    }
  }
}
