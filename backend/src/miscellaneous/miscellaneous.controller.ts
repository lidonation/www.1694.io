import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { MiscellaneousService } from './miscellaneous.service';
import { ZodValidationPipe } from 'src/common/validation';
import {
  miscRouteParam,
  submitTxSchema,
  txHashParam,
} from './miscellaneous.schemas';
import type { SubmitTxInput } from './miscellaneous.schemas';

@Controller('misc')
export class MiscellaneousController {
  constructor(private miscService: MiscellaneousService) {}

  @Get('epochs/first')
  getFirstEpoch() {
    return this.miscService.getFirstEpoch();
  }

  @Get('tx/:hash/exists')
  getTx(@Param('hash', new ZodValidationPipe(miscRouteParam)) hash: string) {
    return this.miscService.checkTxExists(hash);
  }

  @Get('tx/:hash/status')
  @Header('Cache-Control', 'no-store')
  getTxStatus(@Param('hash', new ZodValidationPipe(txHashParam)) hash: string) {
    return this.miscService.transactionStatus(hash);
  }

  @Get('address/:address/utxos')
  getAddressUtxos(
    @Param('address', new ZodValidationPipe(miscRouteParam)) address: string,
  ) {
    return this.miscService.getAddressUtxos(address);
  }
  @Get('stake-addr/:address/payment')
  getRelatedPaymentAddrFromStakeAddr(
    @Param('address', new ZodValidationPipe(miscRouteParam)) address: string,
  ) {
    return this.miscService.getAddressesRelatedToStakeAddress(address);
  }
  @Get('/metrics')
  getMetrics(@Query('scope') scope?: string) {
    if (scope === 'directory') return this.miscService.getDirectoryMetrics();
    if (scope === 'home') return this.miscService.getHomeMetrics();
    return this.miscService.getMetrics();
  }

  @Post('submit-tx')
  submitTx(@Body(new ZodValidationPipe(submitTxSchema)) { tx }: SubmitTxInput) {
    return this.miscService.submitTx(tx);
  }
}
