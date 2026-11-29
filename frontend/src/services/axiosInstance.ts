import axios from 'axios';
import { urls } from '@/constants';
import { getDataFromSession } from '@/lib';
import { endSession, sessionGeneration } from '@/auth/sessionState';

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
    /^\/notifications\//.test(path) ||
    (method !== 'get' &&
      (path === '/attachments/ipfs/add' ||
        /^\/reactions\/(add|remove)$/.test(path) ||
        /^\/notes\/(new|[^/]+\/update)$/.test(path) ||
        /^\/dreps\/(new|[^/]+\/update|metadata\/(save|validate))$/.test(path)))
  );
}

const baseURL = urls.baseServerUrl;

const axiosInstance = axios.create({
  baseURL,
  timeout: 30000,
  withCredentials: true,
});

axiosInstance.interceptors.request.use((config) => {
  config.sessionGeneration =
    config.baseURL === baseURL && requiresSession(config.url, config.method)
      ? sessionGeneration()
      : null;
  if (config.method !== 'get' && config.url !== '/auth/logout') {
    const token =
      typeof window !== 'undefined' && getDataFromSession('pdfUserJwt');
    if (token) {
      config.headers['Authorization'] = `Bearer ${token}`;
    }
  }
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
