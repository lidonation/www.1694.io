import {
  Body,
  Controller,
  Get,
  Header,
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
  plutusDecisionSchema,
  walletLinkChallengeSchema,
  walletLinkEndSchema,
  walletLinkIdSchema,
  walletLinkProofSchema,
  type PlutusDecisionInput,
  type WalletLinkChallengeInput,
  type WalletLinkEndInput,
  type WalletLinkProofInput,
} from './entity-wallet-links.contract';
import { EntityWalletLinksService } from './entity-wallet-links.service';
import { PlutusLinkReviewService } from './plutus-link-review.service';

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

  /** Requirement 9: the cost is stated before a challenge is issued. */
  @Post('transaction/cost')
  @HttpCode(200)
  transactionCost(
    @Req() req: SignedInRequest,
    @Param('slug') slug: string,
    @Body(new ZodValidationPipe(walletLinkChallengeSchema))
    input: WalletLinkChallengeInput,
  ) {
    return this.links.transactionCost(boundSession(req), slug, input);
  }

  @Post('transaction/challenge')
  transactionChallenge(
    @Req() req: SignedInRequest,
    @Param('slug') slug: string,
    @Body(new ZodValidationPipe(walletLinkChallengeSchema))
    input: WalletLinkChallengeInput,
  ) {
    return this.links.transactionChallenge(boundSession(req), slug, input);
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

/** Spec 18 section 5.4: a Plutus script's link is published only by a person. */
@Controller('entity-review/plutus')
@UseGuards(EntityReviewerGuard)
export class PlutusLinkReviewController {
  constructor(private readonly reviews: PlutusLinkReviewService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Req() req: EntityReviewRequest) {
    return this.reviews.queue(req.entityReviewer);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  read(
    @Req() req: EntityReviewRequest,
    @Param('id', new ZodValidationPipe(walletLinkIdSchema)) id: string,
  ) {
    return this.reviews.read(req.entityReviewer, id);
  }

  @Post(':id/decision')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  decide(
    @Req() req: EntityReviewRequest,
    @Param('id', new ZodValidationPipe(walletLinkIdSchema)) id: string,
    @Body(new ZodValidationPipe(plutusDecisionSchema, { required: ['reason'] }))
    input: PlutusDecisionInput,
  ) {
    return this.reviews.decide(req.entityReviewer, id, input);
  }
}
