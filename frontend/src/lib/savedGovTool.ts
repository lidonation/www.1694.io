import { OAuthProvider, OAuthProviderType } from '@/models/oauth';
import { deleteDataFromSession } from './utils';

export function syncSavedGovToolSession(providers: OAuthProvider[]) {
  const provider = providers.find(
    (item) => item.provider === OAuthProviderType.GOVTOOLS && item.accessToken,
  );
  if (!provider) {
    deleteDataFromSession('pdfUserJwt');
    deleteDataFromSession('pdfUserRefreshToken');
    return undefined;
  }
  return {
    jwt: provider.accessToken,
    expiresAt: provider.expiresAt,
    metadata: provider.metadata,
  };
}
