import { Controller, Get, Inject, Res } from '@nestjs/common';
import type { Response } from 'express';
import type { EarlyTreasuryPayments } from './early-treasury-payments';
import { EarlyTreasuryPaymentsService } from './early-treasury-payments.service';

@Controller('analytics/treasury-before-governance')
export class EarlyTreasuryPaymentsController {
  constructor(
    @Inject(EarlyTreasuryPaymentsService)
    private readonly payments: EarlyTreasuryPaymentsService,
  ) {}

  @Get()
  async read(
    @Res({ passthrough: true }) response: Response,
  ): Promise<EarlyTreasuryPayments> {
    const answer = await this.payments.read();
    // @Header would also mark a 503 as cacheable: Nest sets it before the read.
    response.setHeader('Cache-Control', 'public, max-age=60');
    return answer;
  }
}
