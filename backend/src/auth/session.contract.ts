import { OAuth } from 'src/entities/oauth.entity';

export const SESSION_VERSION = 1;

export interface SessionUser {
  stakeKey: string;
}

export type OAuthResponse = Pick<
  OAuth,
  | 'id'
  | 'provider'
  | 'stakeKeyBech32'
  | 'accessToken'
  | 'createdAt'
  | 'updatedAt'
>;
