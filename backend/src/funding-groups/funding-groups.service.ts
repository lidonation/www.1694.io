import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CertifiedBudgetSnapshotReader } from '../actions-proposals/certified-budget-snapshot.reader';
import { BudgetSnapshotStore } from '../actions-proposals/budget-snapshot.store';
import type { FundingGroup, FundingCycle } from './funding-groups.schema';
import type { DirectoryCycle } from './funding-directory.contract';
import { defaultCycleOf } from './grant-rounds';

type GroupRow = {
  slug: string;
  position: number;
  record: Omit<FundingGroup, 'slug' | 'position'>;
};
type CycleRow = {
  group_slug: string;
  slug: string;
  position: number;
  start_date: string;
  end_date: string;
  record: Omit<
    FundingCycle,
    'groupSlug' | 'slug' | 'position' | 'startDate' | 'endDate' | 'actions'
  >;
  actions: FundingCycle['actions'];
};

@Injectable()
export class FundingGroupsService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    @Optional() private readonly snapshots?: BudgetSnapshotStore,
    @Optional() private readonly certified?: CertifiedBudgetSnapshotReader,
  ) {}

  async findAll() {
    // One statement gives menu identities, cycles and defaults one consistent view.
    const rows: (GroupRow & {
      cycles: DirectoryCycle[];
    })[] = await this.db.query(`
      SELECT g.*, COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'slug',c.slug,'label',c.record->>'label','state',c.record->>'state','position',c.position,'round',COALESCE(c.record->>'round','vote'),
        'startDate',c.start_date::text,'endDate',c.end_date::text,
        'hasRecords',(COALESCE(jsonb_array_length(c.record->'proposalList'->'rows'),0)>0 OR EXISTS(SELECT 1 FROM funding_cycle_actions a WHERE a.group_slug=c.group_slug AND a.cycle_slug=c.slug))) ORDER BY c.position)
        FROM funding_cycles c WHERE c.group_slug=g.slug),'[]'::jsonb) AS cycles
      FROM funding_groups g ORDER BY g.position
    `);
    return rows.map(({ slug, position, record, cycles }) => ({
      slug,
      position,
      ...record,
      cycles,
      defaultCycle: defaultCycleOf(cycles),
    }));
  }

  async findCycle(group: string, cycle: string) {
    const rows: (GroupRow & { cycle: CycleRow | null })[] = await this.db.query(
      `SELECT g.*, (
        SELECT to_jsonb(c) || jsonb_build_object(
          'start_date',c.start_date::text,'end_date',c.end_date::text,
          'actions',COALESCE((SELECT jsonb_agg(jsonb_build_object(
            'id',a.action_id,'mark',a.mark,'source',a.source,'readAt',a.read_at::text) ORDER BY a.action_id)
            FROM funding_cycle_actions a WHERE a.group_slug=c.group_slug AND a.cycle_slug=c.slug),'[]'::jsonb))
        FROM funding_cycles c WHERE c.group_slug=g.slug AND c.slug=$2
      ) AS cycle FROM funding_groups g WHERE g.slug=$1`,
      [group, cycle],
    );
    if (!rows.length)
      throw new NotFoundException({
        code: 'unknown_group',
        group,
        message: `Unknown group: ${group}`,
      });
    const c = rows[0].cycle;
    if (!c)
      throw new NotFoundException({
        code: 'unknown_cycle',
        group,
        cycle,
        message: `Unknown cycle for ${group}: ${cycle}`,
      });
    return {
      group: {
        slug: rows[0].slug,
        position: rows[0].position,
        ...rows[0].record,
      },
      cycle: {
        groupSlug: group,
        slug: c.slug,
        position: c.position,
        startDate: c.start_date,
        endDate: c.end_date,
        ...c.record,
        steps: [...c.record.steps].sort((a, b) => a.position - b.position),
        actions: c.actions,
        snapshot:
          c.record.state === 'closed'
            ? ((await this.certified?.readCycle(group, cycle)) ??
              (await this.snapshots?.readCycle(group, cycle)) ??
              null)
            : null,
      },
    };
  }
}
