import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { ZodValidationPipe } from '../common/validation';
import { feeSubmissionSchema } from './fees.contract';
import type { FeeSubmission } from './fees.contract';
import { VotingCenterFeesService } from './voting-center-fees.service';

@Controller('voting-center/fees')
export class VotingCenterFeesController {
  constructor(private readonly fees: VotingCenterFeesService) {}

  @Post('submit')
  @Header('Cache-Control', 'no-store')
  submit(
    @Req() request: Request,
    @Body(new ZodValidationPipe(feeSubmissionSchema)) form: FeeSubmission,
  ) {
    return this.fees.submit(request, form);
  }

  @Get(':txHash')
  @Header('Cache-Control', 'no-store')
  status(
    @Req() request: Request,
    @Param('txHash', new ZodValidationPipe(feeSubmissionSchema.shape.txHash))
    txHash: string,
  ) {
    return this.fees.status(request, txHash);
  }
}
