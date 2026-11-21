import axios from 'axios';
import { urls } from '@/constants';
import { getDataFromSession } from '@/lib';
import { getSessionToken } from '@/auth/session';

const baseURL = urls.baseServerUrl;

const axiosInstance = axios.create({
  baseURL,
  timeout: 30000,
});

axiosInstance.interceptors.request.use((config) => {
  const authToken1694 = getSessionToken();
  if (authToken1694 && typeof window !== 'undefined') {
    const target = new URL(axiosInstance.getUri(config), window.location.href);
    const backend = new URL(
      baseURL || window.location.origin,
      window.location.href,
    );
    if (target.origin === backend.origin) {
      config.headers['Authorization-1694'] = `Bearer ${authToken1694}`;
    } else {
      config.headers.delete('Authorization-1694');
    }
  }
  if (config.method !== 'get') {
    const token =
      typeof window !== 'undefined' && getDataFromSession('pdfUserJwt');
    if (token) {
      config.headers['Authorization'] = `Bearer ${token}`;
    }
  }
  return config;
});

//can also intercept to navigate to an error page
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
