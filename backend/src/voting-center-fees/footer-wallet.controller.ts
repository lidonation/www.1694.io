import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { FooterWalletService } from './footer-wallet.service';

@Controller('footer/platform-wallet')
export class FooterWalletController {
  constructor(private readonly wallet: FooterWalletService) {}

  @Get(':network')
  @Header('Cache-Control', 'no-store')
  read(@Param('network') network: string, @Query('refresh') refresh?: string) {
    return this.wallet.read(network, refresh === '1');
  }
}
