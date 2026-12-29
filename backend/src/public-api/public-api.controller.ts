import { Controller } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { describeApi, readSpec } from './api.routes';
import type { RouteAnswer } from './contract';
import openApi from './openapi.json';
import { PublicRoute } from './public-route';

@Controller()
export class PublicApiController {
  constructor(private readonly config: ConfigService) {}

  @PublicRoute(describeApi)
  describe(): RouteAnswer<typeof describeApi> {
    return {
      name: '1694.io public API',
      version: 1,
      network: this.config.get('CARDANO_NETWORK'),
    };
  }

  @PublicRoute(readSpec)
  spec(): RouteAnswer<typeof readSpec> {
    return openApi;
  }
}
