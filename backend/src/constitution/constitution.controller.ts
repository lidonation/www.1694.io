import { Controller, Get, Inject, Param } from '@nestjs/common';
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

  @Get('versions/:id')
  readVersion(@Param('id') id: string) {
    return this.history.readVersion(id);
  }
}
