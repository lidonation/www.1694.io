import { Module } from '@nestjs/common';
import { GatewayActionsModule } from '../governance/gateway-actions.module';
import { ProjectApprovals } from './project-approvals.service';
import { TrackedProjectsController } from './tracked-projects.controller';
import { TrackedProjectsService } from './tracked-projects.service';

/** To find and compare tracked treasury projects (#942). It reads; the queue writes. */
@Module({
  imports: [GatewayActionsModule],
  controllers: [TrackedProjectsController],
  providers: [ProjectApprovals, TrackedProjectsService],
})
export class TrackedProjectsModule {}
