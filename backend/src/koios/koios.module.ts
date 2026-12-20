import { Module } from '@nestjs/common';
import { KoiosService } from './koios.service';

@Module({
  providers: [KoiosService],
  exports: [KoiosService],
})
export class KoiosModule {}
