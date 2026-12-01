import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy } from 'passport-jwt';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { JwtPayload } from '../auth.dto';
import { Signature } from 'src/entities/signatures.entity';
import { sessionCookieExtractor } from '../session-cookie';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    @InjectDataSource('default')
    private voltaireService: DataSource,
    private configService: ConfigService,
  ) {
    const secret = configService.get<string>('JWT_SECRET');
    if (!secret) {
      throw new Error(
        'JWT_SECRET is not configured. Refusing to start with an insecure default signing key.',
      );
    }
    super({
      jwtFromRequest: sessionCookieExtractor,
      ignoreExpiration: false,
      secretOrKey: secret,
    });
  }

  async validate(payload: JwtPayload) {
    const signature = await this.voltaireService
      .getRepository<Signature>('Signature')
      .findOne({
        where: {
          id: payload.sub,
          stakeKey: payload.stakeKey,
        },
      });

    if (!signature) {
      throw new UnauthorizedException('Invalid token - signature not found');
    }

    if (!payload.loginMethod || !payload.exp) {
      throw new UnauthorizedException('Invalid session');
    }
    return {
      ...signature,
      govtoolSessionId: payload.jti,
      loginMethod: payload.loginMethod,
      expiresAt: new Date(payload.exp * 1000).toISOString(),
    };
  }
}
