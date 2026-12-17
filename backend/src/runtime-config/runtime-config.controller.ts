import { Controller, Get, Header } from '@nestjs/common';
import { RuntimeConfigService } from './runtime-config.service';

@Controller()
export class RuntimeConfigController {
  constructor(private readonly runtimeConfig: RuntimeConfigService) {}

  /** Public projection: frontend settings only, effective values only. */
  @Get('runtime-config')
  @Header('Cache-Control', 'no-store')
  current() {
    return this.runtimeConfig.publicConfig();
  }

  /** Version and freshness for monitoring; never part of readiness. */
  @Get('healthz/runtime-config')
  @Header('Cache-Control', 'no-store')
  health() {
    return this.runtimeConfig.health();
  }
}
