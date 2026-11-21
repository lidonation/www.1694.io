import { syncSavedGovToolSession } from '@/lib/savedGovTool';
import { deleteDataFromSession } from '@/lib/utils';
jest.mock('@/lib/utils', () => ({ deleteDataFromSession: jest.fn() }));
beforeEach(() => jest.clearAllMocks());
it('clears a stale same-tab sign-in when the list is empty after deployment', () => {
  expect(syncSavedGovToolSession([])).toBeUndefined();
  expect(deleteDataFromSession).toHaveBeenCalledWith('pdfUserJwt');
  expect(deleteDataFromSession).toHaveBeenCalledWith('pdfUserRefreshToken');
});
it('restores an owner’s saved access token without exposing refresh credentials', () => {
  expect(
    syncSavedGovToolSession([
      { provider: 'govtools', accessToken: 'owner-access' },
    ]),
  ).toMatchObject({ jwt: 'owner-access' });
  expect(deleteDataFromSession).not.toHaveBeenCalled();
});
