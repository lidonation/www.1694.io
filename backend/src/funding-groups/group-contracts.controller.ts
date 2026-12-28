import { Controller, Get, NotFoundException, Param, Res } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { Response } from 'express';
import { DataSource } from 'typeorm';
import { readTreasuryRecord } from '../treasury-contracts/treasury-record.reader';
import {
  groupContracts,
  groupInstances,
  type GroupContracts,
} from './group-contracts';

@Controller('funding-groups/:group/contracts')
export class GroupContractsController {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  @Get()
  async read(
    @Param('group') group: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<GroupContracts> {
    const [known] = await this.db.query<{ slug: string }[]>(
      'SELECT slug FROM funding_groups WHERE slug=$1',
      [group],
    );
    if (!known)
      throw new NotFoundException({
        code: 'unknown_group',
        group,
        message: `Unknown group: ${group}`,
      });
    const ids = groupInstances(group).map(({ id }) => id);
    const record = await readTreasuryRecord(this.db, [], ids);
    response.setHeader('Cache-Control', 'public, max-age=60');
    return groupContracts(record, group);
  }
}
