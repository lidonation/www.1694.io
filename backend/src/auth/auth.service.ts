import { randomUUID } from 'node:crypto';
import { CardanoSignerService } from './cardano-signer.service';
import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { JwtService, type JwtSignOptions } from '@nestjs/jwt';
import { JwtPayload, LoginMethod, UnifiedLoginDto } from './auth.dto';
import { SignatureRepository } from 'src/repository/voltaire/signature.repository';
import {
  REMEMBERED_SESSION_LIFETIME_SECONDS,
  SESSION_LIFETIME_SECONDS,
} from './session-cookie';

@Injectable()
export class AuthService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly signatureRepository: SignatureRepository,
    private readonly cardanoSigner: CardanoSignerService,
  ) {}

  private async signJWT(payload: JwtPayload, tte: JwtSignOptions['expiresIn']) {
    return this.jwtService.signAsync(
      { ...payload, jti: randomUUID() },
      {
        expiresIn: tte,
      },
    );
  }

  async unifiedLogin(loginDto: UnifiedLoginDto) {
    try {
      switch (loginDto.method) {
        case LoginMethod.HOT_WALLET:
          if (!loginDto.challengeId) {
            throw new HttpException(
              {
                code: 'login_method_retired',
                message: 'Sign a fresh browser-wallet challenge',
              },
              HttpStatus.UNAUTHORIZED,
            );
          }
          loginDto = {
            ...loginDto,
            stakeKey: await this.cardanoSigner.verifyBrowserWallet(loginDto),
          };
          break;
        case LoginMethod.LOGIN_FILE:
          throw new HttpException(
            {
              code: 'login_file_retired',
              message: 'Use CardanoSigner to sign a fresh challenge',
            },
            HttpStatus.UNAUTHORIZED,
          );
        case LoginMethod.CARDANO_SIGNER:
          loginDto = {
            ...loginDto,
            stakeKey: await this.cardanoSigner.verifyAndConsume(loginDto),
          };
          break;
        default:
          throw new HttpException(
            'Invalid login method',
            HttpStatus.BAD_REQUEST,
          );
      }

      if (
        !(await this.signatureRepository.findByStakeKeyAndSignatureKey(
          loginDto.stakeKey,
          loginDto.signatureKey,
        ))
      ) {
        await this.signatureRepository.createSignature({
          stakeKey: loginDto.stakeKey,
          signatureKey: loginDto.signatureKey,
          signature: loginDto.signature,
          type: loginDto.method,
        });
      }
      // A stake-key login never claims a DRep profile; that takes a DRep-key proof (ClaimService).
      return await this.createJWTSession(loginDto);
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        error.message || 'Login failed',
        error.status || HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  linkedRoleToken(link: { id: number; stakeKey: string }, lifetime: number) {
    return this.signJWT(
      { sub: link.id, stakeKey: link.stakeKey, loginMethod: 'linked_role' },
      lifetime,
    );
  }

  /**
   * Refresh JWT token
   */
  async refreshToken(currentUser: any) {
    const jwtPayload: JwtPayload = {
      sub: currentUser?.id,
      stakeKey: currentUser.stakeKey,
      signatureKey: currentUser.signatureKey,
    };

    const accessToken = await this.signJWT(jwtPayload, '24h');

    return {
      access_token: accessToken,
      expiresIn: '24h',
    };
  }

  /**
   * Create JWT session after successful verification
   */
  private async createJWTSession(loginDto: UnifiedLoginDto) {
    const signatureRecord =
      await this.signatureRepository.findByStakeKeyAndSignatureKey(
        loginDto.stakeKey,
        loginDto.signatureKey,
      );

    const jwtPayload: JwtPayload = {
      sub: signatureRecord?.id,
      stakeKey: loginDto.stakeKey,
      signatureKey: loginDto.signatureKey,
      loginMethod: loginDto.method,
      ...(loginDto.method === LoginMethod.HOT_WALLET
        ? { browserWalletChallengeVerified: true }
        : {}),
      iat: Math.floor(Date.now() / 1000),
    };

    const lifetime =
      loginDto.rememberMe === true
        ? REMEMBERED_SESSION_LIFETIME_SECONDS
        : SESSION_LIFETIME_SECONDS;
    const accessToken = await this.signJWT(jwtPayload, lifetime);

    return {
      access_token: accessToken,
      session: {
        stakeKey: loginDto.stakeKey,
        loginMethod: loginDto.method,
        expiresAt: new Date((jwtPayload.iat + lifetime) * 1000).toISOString(),
      },
      user: {
        stakeKey: loginDto.stakeKey,
        key: loginDto.signatureKey,
        signature: loginDto.signature,
        loginMethod: loginDto.method,
      },
    };
  }
}
