import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy } from 'passport-jwt';
import {
  Address,
  RewardAddress,
} from '@emurgo/cardano-serialization-lib-nodejs';
import { customAuthHeaderExtractor } from '../extractors/extractFromCustomAuthHeader';
import { SESSION_VERSION, SessionUser } from '../session.contract';

@Injectable()
export class SessionStrategy extends PassportStrategy(Strategy, 'jwt-session') {
  constructor(config: ConfigService) {
    const secret = config.get<string>('JWT_SECRET');
    if (!secret) throw new Error('JWT_SECRET is not configured');
    super({
      jwtFromRequest: customAuthHeaderExtractor,
      ignoreExpiration: false,
      secretOrKey: secret,
      algorithms: ['HS256'],
    });
  }

  validate(payload: {
    stakeKey?: string;
    sessionVersion?: number;
  }): SessionUser {
    try {
      const reward = RewardAddress.from_address(
        Address.from_bech32(payload.stakeKey),
      );
      if (
        payload.sessionVersion !== SESSION_VERSION ||
        !reward?.payment_cred().to_keyhash()
      ) {
        throw new Error('Invalid session');
      }
      return { stakeKey: payload.stakeKey };
    } catch {
      throw new UnauthorizedException('Please sign in again');
    }
  }
}
