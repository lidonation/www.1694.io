import { CycleMandateService } from './cycle-mandate.service';
import {
  Inject,
  Controller,
  Get,
  Header,
  Param,
  Optional,
} from '@nestjs/common';
import { FundingGroupsService } from './funding-groups.service';

@Controller('funding-groups')
export class FundingGroupsController {
  constructor(
    @Inject(FundingGroupsService) private readonly groups: FundingGroupsService,
    @Optional()
    @Inject(CycleMandateService)
    private readonly mandates?: CycleMandateService,
  ) {}
  @Get()
  @Header('Cache-Control', 'public, max-age=60')
  findAll() {
    return this.groups.findAll();
  }

  @Get(':group/cycles/:cycle')
  @Header('Cache-Control', 'public, max-age=60')
  async findCycle(
    @Param('group') group: string,
    @Param('cycle') cycle: string,
  ) {
    const record = await this.groups.findCycle(group, cycle);
    if (!this.mandates) return record;
    return { ...record, mandateAction: await this.mandates.read(record.cycle) };
  }
}
