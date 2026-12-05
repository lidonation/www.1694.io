import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt.guard';
import { boundSession, type SignedInRequest } from '../auth/session-cookie';
import { ZodValidationPipe } from '../common/validation';
import {
  donationReferenceSchema,
  donorChallengeSchema,
  donorProofSchema,
  type DonorChallengeInput,
  type DonorProofInput,
} from './donor-names.contract';
import { DonorNamesService } from './donor-names.service';

@Controller('donor-names')
@UseGuards(JwtAuthGuard)
export class DonorNamesController {
  constructor(private readonly donors: DonorNamesService) {}

  @Get('mine')
  mine(@Req() req: SignedInRequest) {
    return this.donors.mine(boundSession(req));
  }

  @Get('names')
  names(@Req() req: SignedInRequest) {
    return this.donors.names(boundSession(req));
  }

  @Post('challenge')
  challenge(
    @Req() req: SignedInRequest,
    @Body(new ZodValidationPipe(donorChallengeSchema))
    input: DonorChallengeInput,
  ) {
    return this.donors.challenge(boundSession(req), input);
  }

  @Post()
  name(
    @Req() req: SignedInRequest,
    @Body(new ZodValidationPipe(donorProofSchema)) input: DonorProofInput,
  ) {
    return this.donors.name(boundSession(req), input);
  }

  @Delete(':reference')
  @HttpCode(204)
  remove(
    @Req() req: SignedInRequest,
    @Param('reference', new ZodValidationPipe(donationReferenceSchema))
    reference: string,
  ) {
    return this.donors.remove(boundSession(req), reference);
  }
}
