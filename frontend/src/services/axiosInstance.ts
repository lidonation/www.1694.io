import axios from 'axios';
import { urls } from '@/constants';
import { clearLegacyGovtoolStorage } from '@/auth/govtoolStorage';
import { endSession, sessionGeneration } from '@/auth/sessionState';
import { isOfflineRoute } from '@/lib/offline/rules';

declare module 'axios' {
  interface InternalAxiosRequestConfig {
    sessionGeneration?: number | null;
  }
}

// Mirrors JWT-guarded API routes, not public reads or external GovTool calls.
function requiresSession(url = '', method = 'get') {
  if (/^(?:[a-z]+:)?\/\//i.test(url)) return false;
  const path = '/' + url.replace(/^\//, '').split('?')[0];
  return (
    path === '/auth/session' ||
    /^\/surveys\/[a-f0-9]{64}\/\d+\/link-kit$/.test(path) ||
    (method === 'post' && path === '/surveys/anchor-check') ||
    path === '/dreps/my-claimed-profiles' ||
    /^\/dreps\/[^/]+\/retirement$/.test(path) ||
    /^\/notifications\//.test(path) ||
    (method !== 'get' &&
      (path === '/attachments/ipfs/add' ||
        /^\/reactions\/(add|remove)$/.test(path) ||
        /^\/notes\/(new|[^/]+\/update)$/.test(path) ||
        /^\/dreps\/(new|[^/]+\/update|metadata\/(save|validate))$/.test(path)))
  );
}

const axiosInstance = axios.create({
  timeout: 30000,
  withCredentials: true,
});

axiosInstance.interceptors.request.use((config) => {
  // Read per request: the API base comes from the document config (#735).
  const baseURL = urls.baseServerUrl;
  config.baseURL ??= baseURL;
  config.sessionGeneration =
    config.baseURL === baseURL && requiresSession(config.url, config.method)
      ? sessionGeneration()
      : null;
  // These answers may be kept on the device, so they never see the session.
  if (config.baseURL === baseURL && isOfflineRoute(config.url, config.method))
    config.withCredentials = false;
  clearLegacyGovtoolStorage();
  return config;
});

axiosInstance.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error?.response?.status === 401)
      endSession(error.config?.sessionGeneration ?? null);
    return Promise.reject(error);
  },
);

// Legacy callers may still install the server-error adapter.
export const SetupInterceptors = () =>
  axiosInstance.interceptors.response.use(
    function (response) {
      return response;
    },
    function (error) {
      if (error?.response?.status === 500) {
        throw new Error(error?.response);
      }

      return Promise.reject(error);
    },
  );

export default axiosInstance;
