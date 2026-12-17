import {
  applyDecorators,
  Injectable,
  NotFoundException,
  SetMetadata,
  UseGuards,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RuntimeConfigService } from './runtime-config.service';
import type { BackendRuntimeSettingId } from './runtime-settings.contract';

const RUNTIME_SETTING = 'runtime-config:setting';

/**
 * Server-side gate on the replica's current snapshot. A client that rendered
 * an older revision cannot reach a route the server has since turned off.
 * It does not replace authorization or consent checks on the route.
 */
@Injectable()
export class RuntimeSettingGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly runtimeConfig: RuntimeConfigService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const id = this.reflector.getAllAndOverride<
      BackendRuntimeSettingId | undefined
    >(RUNTIME_SETTING, [context.getHandler(), context.getClass()]);
    if (id !== undefined && !this.runtimeConfig.isEnabled(id))
      throw new NotFoundException();
    return true;
  }
}

export const RequireRuntimeSetting = (id: BackendRuntimeSettingId) =>
  applyDecorators(
    SetMetadata(RUNTIME_SETTING, id),
    UseGuards(RuntimeSettingGuard),
  );
