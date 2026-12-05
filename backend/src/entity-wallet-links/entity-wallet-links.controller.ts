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
import {
  EntityReviewerGuard,
  type EntityReviewRequest,
} from '../auth/guards/entity-reviewer.guard';
import { JwtAuthGuard } from '../auth/guards/jwt.guard';
import { boundSession, type SignedInRequest } from '../auth/session-cookie';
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
} from './entity-wallet-links.contract';
import { EntityWalletLinksService } from './entity-wallet-links.service';

/** The manager's routes: only an approved claimant of the entity; anyone else gets 404. */
@Controller('entities/:slug/wallet-links')
@UseGuards(JwtAuthGuard)
export class EntityWalletLinksController {
  constructor(private readonly links: EntityWalletLinksService) {}

  @Get()
  list(@Req() req: SignedInRequest, @Param('slug') slug: string) {
    return this.links.list(boundSession(req), slug);
  }

  @Get('actions')
  actions(@Req() req: SignedInRequest, @Param('slug') slug: string) {
    return this.links.actions(boundSession(req), slug);
  }

  @Post('challenge')
  challenge(
    @Req() req: SignedInRequest,
    @Param('slug') slug: string,
    @Body(new ZodValidationPipe(walletLinkChallengeSchema))
    input: WalletLinkChallengeInput,
  ) {
    return this.links.challenge(boundSession(req), slug, input);
  }

  @Post()
  prove(
    @Req() req: SignedInRequest,
    @Param('slug') slug: string,
    @Body(new ZodValidationPipe(walletLinkProofSchema))
    input: WalletLinkProofInput,
  ) {
    return this.links.prove(boundSession(req), slug, input);
  }

  @Post(':id/withdraw')
  @HttpCode(200)
  withdraw(
    @Req() req: SignedInRequest,
    @Param('slug') slug: string,
    @Param('id', new ZodValidationPipe(walletLinkIdSchema)) id: string,
    @Body(new ZodValidationPipe(walletLinkEndSchema)) input: WalletLinkEndInput,
  ) {
    return this.links.withdraw(boundSession(req), slug, id, input);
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
