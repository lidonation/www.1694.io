import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import { GovernanceSessionService } from './governance-session.service';
import { GovernanceSessionController } from './governance-session.controller';
import { GovtoolModule } from './govtool.module';
import { BullModule } from '@nestjs/bullmq';
import { Queues } from '../queue/queue.types';
import { CardanoSignerService } from './cardano-signer.service';
import { Module } from '@nestjs/common';
import { ClaimModule } from '../drep/claim.module';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtStrategy } from './strategies/jwt.strategy';

@Module({
  imports: [
    GovtoolModule,
    BlockfrostModule,
    ClaimModule,
    BullModule.registerQueue({ name: Queues.DREP_CLAIM }),
  ],
  controllers: [AuthController, GovernanceSessionController],
  exports: [CardanoSignerService, GovernanceSessionService],
  providers: [
    CardanoSignerService,
    AuthService,
    JwtStrategy,
    GovernanceSessionService,
  ],
})
export class AuthModule {}
