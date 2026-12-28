import { ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { sendsCookie, SESSION_COOKIE } from '../session-cookie';
import { JwtAuthGuard } from './jwt.guard';

/**
 * For reading the session itself. A visitor who never signed in is not an
 * error, so the request passes without a user; any session cookie is verified.
 */
@Injectable()
export class SessionReadGuard extends JwtAuthGuard {
  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request>();
    return sendsCookie(request, SESSION_COOKIE)
      ? super.canActivate(context)
      : true;
  }
}
