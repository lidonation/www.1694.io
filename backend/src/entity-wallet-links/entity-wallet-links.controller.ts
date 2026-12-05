import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { createHash } from 'node:crypto';
import {
  EntityReviewerGuard,
  type EntityReviewRequest,
} from '../auth/guards/entity-reviewer.guard';
import { JwtAuthGuard } from '../auth/guards/jwt.guard';
import { sessionCookieExtractor } from '../auth/session-cookie';
import { ZodValidationPipe } from '../common/validation';
import { reviewEntityParamsSchema } from '../entity-review/entity-review.contract';
import {
  walletLinkChallengeSchema,
  walletLinkEndSchema,
  walletLinkIdSchema,
  walletLinkProofSchema,
  type WalletLinkChallengeInput,
  type WalletLinkEndInput,
  type WalletLinkProofInput,
  type WalletLinkSession,
} from './entity-wallet-links.contract';
import { EntityWalletLinksService } from './entity-wallet-links.service';

type SessionRequest = Request & { user: { stakeKey: string } };
const actor = (req: SessionRequest): WalletLinkSession => ({
  stakeKey: req.user.stakeKey,
  sessionId: createHash('sha256')
    .update(sessionCookieExtractor(req) ?? '')
    .digest('hex'),
});

/** The manager's routes: only an approved claimant of the entity; anyone else gets 404. */
@Controller('entities/:slug/wallet-links')
@UseGuards(JwtAuthGuard)
export class EntityWalletLinksController {
  constructor(private readonly links: EntityWalletLinksService) {}

  @Get()
  list(@Req() req: SessionRequest, @Param('slug') slug: string) {
    return this.links.list(actor(req), slug);
  }

  @Get('actions')
  actions(@Req() req: SessionRequest, @Param('slug') slug: string) {
    return this.links.actions(actor(req), slug);
  }

  @Post('challenge')
  challenge(
    @Req() req: SessionRequest,
    @Param('slug') slug: string,
    @Body(new ZodValidationPipe(walletLinkChallengeSchema))
    input: WalletLinkChallengeInput,
  ) {
    return this.links.challenge(actor(req), slug, input);
  }

  @Post()
  prove(
    @Req() req: SessionRequest,
    @Param('slug') slug: string,
    @Body(new ZodValidationPipe(walletLinkProofSchema))
    input: WalletLinkProofInput,
  ) {
    return this.links.prove(actor(req), slug, input);
  }

  @Post(':id/withdraw')
  @HttpCode(200)
  withdraw(
    @Req() req: SessionRequest,
    @Param('slug') slug: string,
    @Param('id', new ZodValidationPipe(walletLinkIdSchema)) id: string,
    @Body(new ZodValidationPipe(walletLinkEndSchema)) input: WalletLinkEndInput,
  ) {
    return this.links.withdraw(actor(req), slug, id, input);
  }
}

@Controller('entity-review/entities/:entityId/wallet-links')
@UseGuards(EntityReviewerGuard)
export class EntityWalletLinkReviewController {
  constructor(private readonly links: EntityWalletLinksService) {}

  @Post(':id/revoke')
  @HttpCode(200)
  revoke(
    @Req() req: EntityReviewRequest,
    @Param(
      'entityId',
      new ZodValidationPipe(reviewEntityParamsSchema.shape.entityId),
    )
    entityId: string,
    @Param('id', new ZodValidationPipe(walletLinkIdSchema)) id: string,
    @Body(new ZodValidationPipe(walletLinkEndSchema)) input: WalletLinkEndInput,
  ) {
    return this.links.revoke(req.entityReviewer, entityId, id, input);
  }
}
