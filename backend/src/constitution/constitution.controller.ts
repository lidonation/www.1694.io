import { Controller, Get, Inject } from '@nestjs/common';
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
}
