import { Global, Module } from '@nestjs/common';
import { RuntimeConfigService } from './shared/runtime-config.service';
import { RuntimeConfigStore } from './shared/runtime-config.store';

/** Live settings for jobs (#806): inject `RuntimeConfigService` and check `isEnabled`. */
@Global()
@Module({
  providers: [RuntimeConfigStore, RuntimeConfigService],
  exports: [RuntimeConfigService],
})
export class RuntimeConfigModule {}
