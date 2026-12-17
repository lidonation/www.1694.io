import { Global, Module } from '@nestjs/common';
import { RuntimeConfigController } from './runtime-config.controller';
import { RuntimeConfigService } from './runtime-config.service';
import { RuntimeConfigStore } from './runtime-config.store';
import { RuntimeSettingGuard } from './runtime-setting.guard';

@Global()
@Module({
  controllers: [RuntimeConfigController],
  providers: [RuntimeConfigStore, RuntimeConfigService, RuntimeSettingGuard],
  exports: [RuntimeConfigService, RuntimeSettingGuard],
})
export class RuntimeConfigModule {}
