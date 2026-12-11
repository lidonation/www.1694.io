import { isAxiosError } from 'axios';

export const profileRequestMessage = (error: unknown, fallback: string) => {
  if (
    isAxiosError<{ message?: unknown }>(error) &&
    [400, 413].includes(error.response?.status) &&
    typeof error.response?.data?.message === 'string'
  )
    return error.response.data.message;
  return fallback;
};
