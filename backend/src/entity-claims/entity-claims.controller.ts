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
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt.guard';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt.guard';
import { ZodValidationPipe } from '../common/validation';
import {
  claimIdSchema,
  confirmEntityClaimSchema,
  submitEntityClaimSchema,
  type SubmitEntityClaim,
} from './entity-claims.contract';
import { EntityClaimsService } from './entity-claims.service';

type SessionRequest = Request & { user?: { stakeKey: string } };
@Controller('entities')
export class EntityClaimsController {
  constructor(private readonly claims: EntityClaimsService) {}

  @Get(':slug/me')
  @UseGuards(OptionalJwtAuthGuard)
  @Header('Cache-Control', 'no-store')
  me(@Param('slug') slug: string, @Req() req: SessionRequest) {
    return this.claims.me(slug, req.user?.stakeKey);
  }

  @Post(':slug/claims/code')
  @UseGuards(JwtAuthGuard)
  @Header('Cache-Control', 'no-store')
  code(@Param('slug') slug: string, @Req() req: SessionRequest) {
    return this.claims.issueCode(slug, req.user.stakeKey);
  }

  @Post(':slug/claims')
  @UseGuards(JwtAuthGuard)
  @Header('Cache-Control', 'no-store')
  submit(
    @Param('slug') slug: string,
    @Req() req: SessionRequest,
    @Body(new ZodValidationPipe(submitEntityClaimSchema))
    input: SubmitEntityClaim,
  ) {
    return this.claims.submit(slug, req.user.stakeKey, input);
  }
}

@Controller('entity-claims')
export class OwnEntityClaimsController {
  constructor(private readonly claims: EntityClaimsService) {}

  @Get(':id')
  @UseGuards(JwtAuthGuard)
  @Header('Cache-Control', 'no-store')
  read(
    @Param('id', new ZodValidationPipe(claimIdSchema)) id: string,
    @Req() req: SessionRequest,
  ) {
    return this.claims.read(id, req.user.stakeKey);
  }

  @Post(':id/resend')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  @Header('Cache-Control', 'no-store')
  resend(
    @Param('id', new ZodValidationPipe(claimIdSchema)) id: string,
    @Req() req: SessionRequest,
  ) {
    return this.claims.resend(id, req.user.stakeKey);
  }

  @Post(':id/confirm')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  confirm(
    @Param('id', new ZodValidationPipe(claimIdSchema)) id: string,
    @Body(new ZodValidationPipe(confirmEntityClaimSchema))
    input: { token: string },
  ) {
    return this.claims.confirm(id, input.token);
  }
}
