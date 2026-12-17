import {
  archiveEligibility,
  GovtoolBudgetArchiveService,
} from './govtool-budget-archive.service';
import { EkklesiaResultsReader } from './ekklesia-results.reader';
import { syncedProposalId } from './synced-proposal.contract';
import { ProposalRecordService } from './proposal-record.service';
import { ACTION_REFERENCE } from '../proposals/proposals.service';
import { CycleProposalsService } from './cycle-proposals.service';
import { BudgetInteractionService } from './budget-interaction.service';
import type { Signature } from '../entities/signatures.entity';
import type {
  BudgetCommentInput,
  BudgetVoteInput,
  BudgetChangeInput,
} from './budget-interaction.schemas';
import { HttpService } from '@nestjs/axios';
import {
  BadGatewayException,
  Injectable,
  Optional,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { catchError, firstValueFrom } from 'rxjs';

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

  constructor(
    private configService: ConfigService,
    private httpService: HttpService,
    @Optional() private readonly budget?: BudgetInteractionService,
    @Optional() private readonly lists?: CycleProposalsService,
    @Optional() private readonly records?: ProposalRecordService,
    @Optional() private readonly archive?: GovtoolBudgetArchiveService,
    @Optional() private readonly ekklesia?: EkklesiaResultsReader,
  ) {
    this.BASE_URL = this.configService.get<string>('PDF_BASE_URL') || '';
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
  findAll(query: Record<string, unknown>) {
    if (!this.lists)
      throw new ServiceUnavailableException('Cycle list service unavailable.');
    return this.lists.findAll(query);
  }
  getDatasetFreshness(query: Record<string, unknown> = {}) {
    if (!this.lists)
      throw new ServiceUnavailableException('Cycle list service unavailable.');
    return this.lists.getFreshness(query);
  }
  download(query: Record<string, unknown>) {
    if (!this.lists)
      throw new ServiceUnavailableException('Cycle list service unavailable.');
    return this.lists.download(query);
  }
  async findSourceRecord(id: string) {
    if (!this.records)
      throw new ServiceUnavailableException(
        'Proposal record service unavailable.',
      );
    const record = await this.records.findOne(id);
    if (!record) throw new NotFoundException('Proposal record not found.');
    return { record };
  }
  async findOne(id: string): Promise<any> {
    if (this.archive && (await this.archive.applies(id))) {
      const [archived, record] = await Promise.all([
        this.archive.read(id),
        this.records?.findOne(id),
      ]);
      return {
        data: archived.document,
        record: record ?? null,
        archive: archived.source,
      };
    }
    const pendingRecord = this.records?.findOne(id) ?? Promise.resolve(null);
    if (ACTION_REFERENCE.test(id)) {
      const record = await pendingRecord;
      if (record) return { data: null, record };
    }
    const [data, record] = await Promise.all([
      this.readDocument(id),
      pendingRecord,
    ]);
    if (!this.records) return data;
    return {
      ...data,
      record: record
        ? {
            ...record,
            offchainText: {
              availability: 'imported',
              format: 'source',
              value: data as unknown,
            },
          }
        : null,
    };
  }

  private async readDocument(id: string): Promise<any> {
    try {
      const url = `${this.BASE_URL}/bds/${encodeURIComponent(id)}`;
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
    if (this.archive && (await this.archive.applies(id))) {
      const record = await this.archive.read(id);
      return { data: record.comments, archive: record.source };
    }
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
      return this.budget ? await this.budget.commentReceipts(id, data) : data;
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

  async uploadCommentImage(
    id: string,
    file: Express.Multer.File,
    session: Signature,
  ) {
    await this.archive?.guardWrite(id);
    return this.interactions().uploadCommentImage(id, file, session);
  }

  async createComment(
    id: string,
    body: BudgetCommentInput,
    session: Signature,
  ) {
    await this.archive?.guardWrite(id);
    return this.interactions().createComment(id, body, session);
  }
  private interactions() {
    if (!this.budget)
      throw new ServiceUnavailableException(
        'Budget interactions are unavailable.',
      );
    return this.budget;
  }
  async eligibility(id: string, session?: Signature) {
    if (await this.archive?.applies(id)) return archiveEligibility;
    return this.interactions().eligibility(id, session);
  }
  async tally(id: string) {
    if (syncedProposalId.test(id)) {
      if (!this.ekklesia)
        throw new ServiceUnavailableException(
          'Ekklesia results are unavailable.',
        );
      return this.ekklesia.tally(id);
    }
    if (this.archive && (await this.archive.applies(id)))
      return this.archive.tally(id);
    return this.interactions().tally(id);
  }
  async changeVote(id: string, body: BudgetChangeInput, session: Signature) {
    await this.archive?.guardWrite(id);
    return this.interactions().changeVote(id, body, session);
  }
  async withdrawVote(id: string, session: Signature) {
    await this.archive?.guardWrite(id);
    return this.interactions().withdrawVote(id, session);
  }

  async findPoll(id: string): Promise<any> {
    if (this.archive && (await this.archive.applies(id))) {
      const record = await this.archive.read(id);
      return { data: record.poll ? [record.poll] : [], archive: record.source };
    }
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

  async createVote(id: string, body: BudgetVoteInput, session: Signature) {
    await this.archive?.guardWrite(id);
    return this.interactions().createVote(id, body, session);
  }
}
