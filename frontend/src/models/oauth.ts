export enum OAuthProviderType {
  GOVTOOLS = 'govtools',
}

import type { GovtoolStatus } from '@/services/requests/govtoolSession';

/** Metadata the cookie-bound `auth/oauth/providers` route returns; never credentials. */
export interface OAuthProvider extends GovtoolStatus {
  provider: OAuthProviderType;
}
