import { Controller, Get, Inject, Res } from '@nestjs/common';
import type { Response } from 'express';
import type {
  CatalystTransfers,
  EarlyTreasuryPayments,
} from './early-treasury-payments';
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
    return cacheable(response, await this.payments.read());
  }

  @Get('catalyst-transfers')
  async catalystTransfers(
    @Res({ passthrough: true }) response: Response,
  ): Promise<CatalystTransfers> {
    return cacheable(response, await this.payments.catalystTransfers());
  }
}

/** @Header would also mark a 503 as cacheable: Nest sets it before the read. */
function cacheable<T>(response: Response, answer: T): T {
  response.setHeader('Cache-Control', 'public, max-age=60');
  return answer;
}
