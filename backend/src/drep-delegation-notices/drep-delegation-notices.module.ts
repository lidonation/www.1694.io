import { Module } from '@nestjs/common';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import { GatewayActionsModule } from '../governance/gateway-actions.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { DRepDelegationNotices } from './drep-delegation-notices';

@Module({
  imports: [BlockfrostModule, GatewayActionsModule, NotificationsModule],
  providers: [DRepDelegationNotices],
})
export class DRepDelegationNoticesModule {}
