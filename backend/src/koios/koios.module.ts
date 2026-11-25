import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { KoiosService } from './koios.service';

@Module({
  imports: [HttpModule],
  providers: [KoiosService],
  exports: [KoiosService],
})
export class KoiosModule {}
