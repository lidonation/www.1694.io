import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/**
 * Public reads with an optional session. A missing, forged, expired or revoked
 * session (JwtStrategy throws for a removed signature) is an anonymous reader:
 * it never grants privileges and never fails the public response.
 */
@Injectable()
export class OptionalJwtAuthGuard extends AuthGuard('jwt') {
  handleRequest<TUser>(error: unknown, user: TUser): TUser | undefined {
    return error || !user ? undefined : user;
  }
}
