import { Inject, Controller, Get, Header, Param } from '@nestjs/common';
import { FundingGroupsService } from './funding-groups.service';

@Controller('funding-groups')
export class FundingGroupsController {
  constructor(
    @Inject(FundingGroupsService) private readonly groups: FundingGroupsService,
  ) {}
  @Get()
  @Header('Cache-Control', 'public, max-age=60')
  findAll() {
    return this.groups.findAll();
  }

  @Get(':group/cycles/:cycle')
  @Header('Cache-Control', 'public, max-age=60')
  findCycle(@Param('group') group: string, @Param('cycle') cycle: string) {
    return this.groups.findCycle(group, cycle);
  }
}
