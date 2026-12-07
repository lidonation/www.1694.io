import {
  BadRequestException,
  Controller,
  Get,
  Inject,
  Param,
  Query,
} from '@nestjs/common';
import { ConstitutionService } from './constitution.service';

@Controller('constitution')
export class ConstitutionController {
  constructor(
    @Inject(ConstitutionService) private readonly history: ConstitutionService,
  ) {}

  @Get()
  read() {
    return this.history.read();
  }

  @Get('compare')
  compare(@Query('from') from: unknown, @Query('to') to: unknown) {
    if (
      typeof from !== 'string' ||
      typeof to !== 'string' ||
      !from.trim() ||
      !to.trim() ||
      from.length > 128 ||
      to.length > 128
    ) {
      throw new BadRequestException(
        'Supply one from and one to constitution version id',
      );
    }
    return this.history.compare(from, to);
  }

  @Get('versions/:id')
  readVersion(@Param('id') id: string) {
    return this.history.readVersion(id);
  }
}
