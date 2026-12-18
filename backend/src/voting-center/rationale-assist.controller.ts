import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Header,
  HttpCode,
  HttpException,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { actionRef } from '../action-surveys/action-surveys.contract';
import { AiConnectionStore } from '../ai/ai-connection.store';
import {
  AiProviderError,
  aiProviderId,
  type AiProviderId,
} from '../ai/ai-provider';
import { OpenRouterProvider } from '../ai/openrouter.provider';
import { AiProviderFactory } from '../ai/ai-provider.factory';
import { GovernanceSessionService } from '../auth/governance-session.service';
import { ZodValidationPipe } from '../common/validation';
import { DrepQueueService } from './drep-queue.service';
import {
  aiAuthorization,
  aiConnect,
  aiConnectionQuery,
  rationaleAssistRequest,
  proposalChatRequest,
  type ProposalChatRequest,
  type AiAuthorization,
  type AiConnect,
  type AiOwner,
  type RationaleAssistRequest,
} from './rationale-assist.contract';
import { RationaleAssistService } from './rationale-assist.service';
import { RoleVoteService } from './role-votes/role-vote.service';

/** Voters connect their own AI provider account, which then pays for drafting help. */
@Controller('voting-center')
export class RationaleAssistController {
  private readonly origins: ReadonlySet<string>;

  constructor(
    private readonly sessions: GovernanceSessionService,
    private readonly providers: AiProviderFactory,
    private readonly connections: AiConnectionStore,
    private readonly assistant: RationaleAssistService,
    private readonly queue: DrepQueueService,
    private readonly roleVotes: RoleVoteService,
    config: ConfigService,
  ) {
    this.origins = new Set(
      (config.get<string>('AUTH_ALLOWED_ORIGINS') ?? '')
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    );
  }

  private async owner(
    request: Request,
    { role, credential: expected }: AiOwner,
  ) {
    const { credential } = await this.sessions.require(request, role);
    if (credential !== expected)
      throw new ForbiddenException('Voting Center account changed');
    return { role, credential };
  }

  @Get('ai/connections')
  @Header('Cache-Control', 'no-store')
  async list(
    @Query(new ZodValidationPipe(aiConnectionQuery)) input: AiOwner,
    @Req() request: Request,
  ) {
    const owner = await this.owner(request, input);
    if (!this.connections.enabled) return { available: false, providers: [] };
    const connected = await this.connections.list(owner);
    return {
      available: true,
      providers: this.providers.ids().map((id) => ({
        id,
        connection: connected.find((row) => row.provider === id) ?? null,
      })),
    };
  }

  @Get('ai/openrouter/models')
  @Header('Cache-Control', 'no-store')
  async models(
    @Query(new ZodValidationPipe(aiConnectionQuery)) input: AiOwner,
    @Req() request: Request,
  ) {
    await this.owner(request, input);
    if (!this.connections.enabled)
      throw new HttpException('ai_assist_unavailable', 503);
    const provider = this.providers.get('openrouter');
    if (!(provider instanceof OpenRouterProvider))
      throw new HttpException('ai_assist_unavailable', 503);
    try {
      return await provider.catalog();
    } catch (error) {
      if (!(error instanceof AiProviderError)) throw error;
      throw new HttpException('ai_assist_unavailable', 503);
    }
  }

  @Post('ai/:provider/authorize')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async authorize(
    @Param('provider', new ZodValidationPipe(aiProviderId))
    provider: AiProviderId,
    @Body(new ZodValidationPipe(aiAuthorization)) input: AiAuthorization,
    @Req() request: Request,
  ) {
    await this.owner(request, input);
    if (!this.connections.enabled)
      throw new HttpException('ai_assist_unavailable', 503);
    // The provider returns the code to this URL, so it must be one of our own pages.
    const callback = new URL(input.callbackUrl);
    if (
      !['https:', 'http:'].includes(callback.protocol) ||
      callback.username ||
      callback.password ||
      !this.origins.has(callback.origin)
    )
      throw new ForbiddenException('Callback must be on this site');
    return {
      url: this.providers.get(provider).authorizationUrl(input),
    };
  }

  @Post('ai/:provider/connect')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async connect(
    @Param('provider', new ZodValidationPipe(aiProviderId))
    provider: AiProviderId,
    @Body(new ZodValidationPipe(aiConnect)) input: AiConnect,
    @Req() request: Request,
  ) {
    const owner = await this.owner(request, input);
    if (!this.connections.enabled)
      throw new HttpException(
        { code: 'ai_assist_unavailable', message: 'ai_assist_unavailable' },
        503,
      );
    let key: string;
    try {
      key = await this.providers.get(provider).exchangeCode(input);
    } catch (error) {
      if (!(error instanceof AiProviderError)) throw error;
      const rejected = error.failure === 'unauthorized';
      throw new HttpException(
        {
          code: rejected ? 'ai_code_rejected' : 'ai_unavailable',
          message: rejected ? 'ai_code_rejected' : 'ai_unavailable',
        },
        rejected ? 400 : 502,
      );
    }
    return this.connections.save(owner, provider, key);
  }

  @Delete('ai/:provider/connection')
  @HttpCode(204)
  async disconnect(
    @Param('provider', new ZodValidationPipe(aiProviderId))
    provider: AiProviderId,
    @Query(new ZodValidationPipe(aiConnectionQuery)) input: AiOwner,
    @Req() request: Request,
  ) {
    const owner = await this.owner(request, input);
    await this.connections.remove(owner, provider);
  }

  @Post('actions/:action/rationale/assist')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async assist(
    @Param('action', new ZodValidationPipe(actionRef)) action: string,
    @Body(new ZodValidationPipe(rationaleAssistRequest))
    input: RationaleAssistRequest,
    @Req() request: Request,
  ) {
    const owner = await this.eligibleOwner(request, input, action);
    return this.assistant.assist(owner, action, input);
  }

  @Post('actions/:action/rationale/chat')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async chat(
    @Param('action', new ZodValidationPipe(actionRef)) action: string,
    @Body(new ZodValidationPipe(proposalChatRequest))
    input: ProposalChatRequest,
    @Req() request: Request,
  ) {
    const owner = await this.eligibleOwner(request, input, action);
    return this.assistant.chat(owner, action, input);
  }

  private async eligibleOwner(
    request: Request,
    input: AiOwner,
    action: string,
  ) {
    const owner = await this.owner(request, input);
    if (owner.role === 'committee') {
      const { eligible } = await this.roleVotes.eligibility(request, action);
      if (!eligible)
        throw new NotFoundException('Action is not open for this role');
    } else {
      await this.queue.review(owner.credential, action);
    }
    return owner;
  }
}
