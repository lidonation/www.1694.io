import { Controller, Get, Inject, Param } from '@nestjs/common';
import { ZodValidationPipe } from '../common/validation';
import { stakeAddressParam } from '../voter/voter.schemas';
import type { WalletEarlyPayments } from './early-treasury-payments';
import { EarlyTreasuryPaymentsService } from './early-treasury-payments.service';

@Controller('voters/:stakeKey/payments-before-governance')
export class WalletEarlyPaymentsController {
  constructor(
    @Inject(EarlyTreasuryPaymentsService)
    private readonly payments: EarlyTreasuryPaymentsService,
  ) {}

  /** What one stake address received. There is no list of addresses (#922, R4). */
  @Get()
  read(
    @Param('stakeKey', new ZodValidationPipe(stakeAddressParam))
    stakeAddress: string,
  ): Promise<WalletEarlyPayments> {
    return this.payments.readWallet(stakeAddress);
  }
}
