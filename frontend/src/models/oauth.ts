export enum OAuthProviderType {
  GOVTOOLS = 'govtools',
}

export interface OAuthProvider {
  provider: OAuthProviderType;
  id: number;
  authenticated: boolean;
  expiresAt?: Date;
  providerUserId?: string;
  stakeKeyBech32: string;
  metadata?: ExternalOAuthMetadata[OAuthProviderType];
}

export type ExternalOAuthMetadata = {
  [OAuthProviderType.GOVTOOLS]: GovToolsMetadata;
};
export type GovToolsMetadata = {
  keyType: 'stake' | 'drep';
};

export type GovToolsJwtPayload = {
  id: number;
  stakeKey: string;
  dRepID: string;
  iat: number;
  exp: number;
};
