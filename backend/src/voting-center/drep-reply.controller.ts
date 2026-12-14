import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Header,
  Headers,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { actionRef } from '../action-surveys/action-surveys.contract';
import type { VotingCenterRole } from '../auth/governance-session.contract';
import { GovernanceSessionService } from '../auth/governance-session.service';
import { ZodValidationPipe } from '../common/validation';
import {
  replyId,
  replyInput,
  replyPage,
  type ReplyInput,
} from './drep-reply.contract';
import { DrepReplyService } from './drep-reply.service';

const credentialHeader = 'x-governance-credential';
const replyPath = 'actions/:action/reply';
const itemPath = `${replyPath}/:id`;

@Controller('voting-center')
export class DrepReplyController {
  constructor(
    private readonly sessions: GovernanceSessionService,
    private readonly replies: DrepReplyService,
  ) {}

  private async require(
    request: Request,
    role: VotingCenterRole,
    expected: string,
  ) {
    const session = await this.sessions.require(request, role);
    if (session.credential !== expected)
      throw new ForbiddenException('Voting Center account changed');
    return session;
  }

  @Get(replyPath)
  @Header('Cache-Control', 'no-store')
  async read(
    @Param('action', new ZodValidationPipe(actionRef)) action: string,
    @Headers(credentialHeader) expected: string,
    @Req() request: Request,
  ) {
    const { credential } = await this.require(request, 'drep', expected);
    return this.replies.read(credential, action);
  }

  @Post(replyPath)
  @Header('Cache-Control', 'no-store')
  async post(
    @Param('action', new ZodValidationPipe(actionRef)) action: string,
    @Body(new ZodValidationPipe(replyInput)) input: ReplyInput,
    @Headers(credentialHeader) expected: string,
    @Req() request: Request,
  ) {
    const { credential } = await this.require(request, 'drep', expected);
    return this.replies.post(credential, action, input.text);
  }

  @Patch(itemPath)
  @Header('Cache-Control', 'no-store')
  async edit(
    @Param('action', new ZodValidationPipe(actionRef)) action: string,
    @Param('id', new ZodValidationPipe(replyId)) id: string,
    @Body(new ZodValidationPipe(replyInput)) input: ReplyInput,
    @Headers(credentialHeader) expected: string,
    @Req() request: Request,
  ) {
    const { credential } = await this.require(request, 'drep', expected);
    return this.replies.edit(credential, action, id, input.text);
  }

  @Delete(itemPath)
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  async remove(
    @Param('action', new ZodValidationPipe(actionRef)) action: string,
    @Param('id', new ZodValidationPipe(replyId)) id: string,
    @Headers(credentialHeader) expected: string,
    @Req() request: Request,
  ) {
    const { credential } = await this.require(request, 'drep', expected);
    await this.replies.remove(credential, action, id);
  }

  @Get('record/replies')
  @Header('Cache-Control', 'no-store')
  async record(
    @Query('page', new ZodValidationPipe(replyPage)) page: number,
    @Headers(credentialHeader) expected: string,
    @Req() request: Request,
  ) {
    const { delegatedTo } = await this.require(request, 'delegator', expected);
    if (!delegatedTo) throw new ForbiddenException('Delegation required');
    return this.replies.record(delegatedTo, page);
  }
}
