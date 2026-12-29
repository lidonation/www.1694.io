import { Controller, Get } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Controller('v1')
export class PublicApiController {
  constructor(private readonly config: ConfigService) {}

  @Get()
  describe() {
    return {
      name: '1694.io public API',
      version: 1,
      network: this.config.get<string>('CARDANO_NETWORK'),
    };
  }
}
