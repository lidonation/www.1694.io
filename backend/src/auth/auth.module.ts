import { ClaimModule } from '../drep/claim.module';
import { Module } from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { GovtoolsOAuthProvider } from './providers/govtools-oauth.provider';
import { JwtStrategy } from './strategies/jwt.strategy';

import { SessionStrategy } from './strategies/session.strategy';

@Module({
  imports: [ClaimModule],
  controllers: [AuthController],
  providers: [AuthService, GovtoolsOAuthProvider, JwtStrategy, SessionStrategy],
})
export class AuthModule {}
