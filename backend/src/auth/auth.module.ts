import { GovtoolModule } from './govtool.module';
import { BullModule } from '@nestjs/bullmq';
import { Queues } from '../queue/queue.types';
import { CardanoSignerService } from './cardano-signer.service';
import { Module } from '@nestjs/common';
import { ClaimModule } from '../drep/claim.module';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { GovtoolsOAuthProvider } from './providers/govtools-oauth.provider';
import { JwtStrategy } from './strategies/jwt.strategy';

@Module({
  imports: [
    GovtoolModule,
    ClaimModule,
    BullModule.registerQueue({ name: Queues.DREP_CLAIM }),
  ],
  controllers: [AuthController],
  providers: [
    CardanoSignerService,
    AuthService,
    GovtoolsOAuthProvider,
    JwtStrategy,
  ],
})
export class AuthModule {}
