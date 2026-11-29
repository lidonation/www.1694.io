import { afterEach, expect, test, vi } from 'vitest';
import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import axiosInstance from '@/services/axiosInstance';
import {
  startSession,
  clearSession,
  onSessionEnded,
  sessionGeneration,
  endSession,
} from '@/auth/sessionState';
import { AuthMethod } from '../../../types/auth';
const session = {
  stakeKey: 'stakeA',
  loginMethod: AuthMethod.HOT_WALLET,
  expiresAt: '2027-01-01T00:00:00Z',
};
afterEach(clearSession);
function rejected(config: InternalAxiosRequestConfig) {
  return Promise.reject(
    new AxiosError('Unauthorized', '401', config, undefined, {
      status: 401,
      statusText: 'Unauthorized',
      data: {},
      headers: {},
      config,
    }),
  );
}
test('a protected request ends a known session once for concurrent 401s', async () => {
  const notice = vi.fn();
  const unsubscribe = onSessionEnded(notice);
  startSession(session);
  await Promise.allSettled([
    axiosInstance.post('/notes/new', {}, { adapter: rejected }),
    axiosInstance.post('/dreps/new', {}, { adapter: rejected }),
  ]);
  expect(notice).toHaveBeenCalledOnce();
  expect(sessionGeneration()).toBeNull();
  unsubscribe();
});
test('public, login and foreign-service 401s do not end a known session', async () => {
  const notice = vi.fn();
  const unsubscribe = onSessionEnded(notice);
  startSession(session);
  for (const url of [
    '/notes/all',
    '/auth/login',
    'https://other.example/notes/new',
  ])
    await axiosInstance.post(url, {}, { adapter: rejected }).catch(() => {});
  expect(notice).not.toHaveBeenCalled();
  expect(sessionGeneration()).not.toBeNull();
  unsubscribe();
});
test('an old request cannot expire a newly signed-in session', async () => {
  const old = startSession(session);
  startSession({ ...session, stakeKey: 'stakeB' });
  endSession(old);
  expect(sessionGeneration()).not.toBeNull();
});
test('signed-out failures do not raise a session-ended notice', async () => {
  const notice = vi.fn();
  const unsubscribe = onSessionEnded(notice);
  clearSession();
  await axiosInstance
    .post('/notes/new', {}, { adapter: rejected })
    .catch(() => {});
  expect(notice).not.toHaveBeenCalled();
  unsubscribe();
});

test('an expired profile-image upload ends the current session', async () => {
  const notice = vi.fn();
  const unsubscribe = onSessionEnded(notice);
  startSession(session);
  try {
    await axiosInstance
      .post('/attachments/ipfs/add', new FormData(), {
        adapter: rejected,
      })
      .catch(() => {});
    expect(notice).toHaveBeenCalledOnce();
    expect(sessionGeneration()).toBeNull();
  } finally {
    unsubscribe();
  }
});

test('a self-host check 401 enters shared session recovery', async () => {
  const notice = vi.fn();
  const unsubscribe = onSessionEnded(notice);
  startSession(session);
  try {
    await axiosInstance
      .post('/dreps/metadata/validate', {}, { adapter: rejected })
      .catch(() => {});
    expect(notice).toHaveBeenCalledOnce();
    expect(sessionGeneration()).toBeNull();
  } finally {
    unsubscribe();
  }
});
