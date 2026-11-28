import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/** Invalid or absent credentials never grant privileges on a public read. */
@Injectable()
export class OptionalJwtAuthGuard extends AuthGuard('jwt') {
  handleRequest<TUser>(error: unknown, user: TUser): TUser {
    if (error) throw error;
    return user || undefined;
  }
}
