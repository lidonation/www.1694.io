import { expect, test, vi } from 'vitest';
const mocks = vi.hoisted(() => ({
  deleteItem: vi.fn(() => Promise.reject(new Error('blocked'))),
}));
vi.mock('@/lib/indexedDb', () => ({
  deleteItemFromIndexedDB: mocks.deleteItem,
}));
vi.mock('@/auth/providers/cardanoMeshProvider', () => ({
  CardanoMeshProvider: class {},
}));
vi.mock('@/auth/providers/cardanoSignerProvider', () => ({
  CardanoSignerProvider: class {},
}));
import { initializeAuthentication } from '@/auth/initAuth';
import { LOGIN_FILE_LS_KEY } from '@/lib/localStorage';
import { AuthMethod } from '../../../types/auth';

test('removes a retired reusable login file left in the browser', async () => {
  initializeAuthentication();
  expect(mocks.deleteItem).toHaveBeenCalledWith(LOGIN_FILE_LS_KEY);
  await Promise.resolve();
  expect(Object.values(AuthMethod)).not.toContain('login_file');
});
