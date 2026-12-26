import {
  Controller,
  Get,
  Header,
  Headers,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, timingSafeEqual } from 'node:crypto';
import { RuntimeConfigService } from './runtime-config.service';
import {
  runtimeSettings,
  type RuntimeSettingValues,
} from './runtime-settings.contract';

const digest = (value: string) => createHash('sha256').update(value).digest();

@Controller()
export class RuntimeConfigController {
  constructor(
    private readonly runtimeConfig: RuntimeConfigService,
    private readonly config: ConfigService,
  ) {}

  /** Public projection: frontend settings only, effective values only. */
  @Get('runtime-config')
  @Header('Cache-Control', 'no-store')
  current() {
    return this.runtimeConfig.publicConfig();
  }

  /** A private sample from this replica, not proof of downstream convergence. */
  @Get('runtime-config/observed')
  @Header('Cache-Control', 'no-store')
  observed(@Headers('authorization') authorization?: string) {
    const token = this.config.get<string>('RUNTIME_CONFIG_READ_TOKEN');
    if (
      !token ||
      token.length < 32 ||
      !authorization?.startsWith('Bearer ') ||
      !timingSafeEqual(
        digest(token),
        digest(authorization.slice('Bearer '.length)),
      )
    ) {
      throw new NotFoundException();
    }
    const { environment, status, revision, ageSeconds } =
      this.runtimeConfig.health();
    const effective: RuntimeSettingValues = {};
    for (const setting of runtimeSettings) {
      if ('baselineApp' in setting) continue; // Frontend-only env baselines.
      const { id, networks } = setting;
      if (networks.some((network) => network === environment))
        effective[id] = this.runtimeConfig.isEnabled(id);
    }
    return { environment, status, revision, ageSeconds, effective };
  }

  /** Version and freshness for monitoring; never part of readiness. */
  @Get('healthz/runtime-config')
  @Header('Cache-Control', 'no-store')
  health() {
    return this.runtimeConfig.health();
  }
}
