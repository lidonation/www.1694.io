import {
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Request } from 'express';
import { SessionUser } from '../session.contract';

@Injectable()
export class StoredProviderGuard extends AuthGuard('jwt-session') {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    await super.canActivate(context);
    const request = context
      .switchToHttp()
      .getRequest<Request & { user: SessionUser }>();
    for (const value of [
      request.query?.stakeKeyBech32,
      request.body?.stakeKeyBech32,
    ]) {
      if (value !== undefined && value !== request.user.stakeKey) {
        throw new ForbiddenException(
          'Stake address does not match the session',
        );
      }
    }
    return true;
  }
}
