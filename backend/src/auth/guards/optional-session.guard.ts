import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

@Injectable()
export class OptionalSessionGuard extends AuthGuard('jwt-session') {
  handleRequest<TUser>(_error: unknown, user: TUser): TUser {
    return user || undefined;
  }
}
