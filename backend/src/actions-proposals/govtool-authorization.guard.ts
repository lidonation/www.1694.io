import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Request } from 'express';

@Injectable()
export class GovtoolAuthorizationGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const authorization = context.switchToHttp().getRequest<Request>()
      .headers.authorization;
    if (!authorization?.trim()) {
      throw new UnauthorizedException('GovTool authorization required');
    }
    return true;
  }
}
