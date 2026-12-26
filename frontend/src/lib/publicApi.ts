import { urls } from '@/constants/urls';
import { createPublicFetcher } from '../../../packages/agent-tools/src/public-fetcher';

/** Reads the 1694.io API without the visitor's session, for one call. */
export const publicApi = (signal?: AbortSignal) =>
  createPublicFetcher({
    apiUrl: new URL(urls.baseServerUrl, globalThis.location?.href).href,
    signal,
  });
