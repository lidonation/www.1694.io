'use client';
import { AuthProvider, useAuth } from '@/context/authContext';
import { AuthenticationService } from '@/auth/authService';
import { AuthMethod } from '../../../../../types/auth';
import ProposalComments from '@/components/proposals/ProposalComments';
import { detailFromEnvelope } from '@/lib/proposalDetail';
import { envelope } from '@/dev/fixtures/proposalDetail';
class FixtureService extends AuthenticationService {
  override async reconnect() {
    return {
      success: true,
      session: {
        stakeKey: 'stake_reader',
        loginMethod: AuthMethod.HOT_WALLET,
        expiresAt: '2030-01-01T00:00:00Z',
      },
      accountInfo: {
        address: 'addr_reader',
        addressBech32: 'addr_reader',
        stakeKeyBech32: 'stake_reader',
      },
    };
  }
  override getActiveProviderName() {
    return AuthMethod.HOT_WALLET;
  }
}
const service = new FixtureService();
function Body() {
  const { isAuthenticated } = useAuth();
  if (!isAuthenticated) return null;
  const detail = detailFromEnvelope(envelope)!;
  return (
    <div
      className="bg-surface-page text-text-primary p-space-4 md:p-space-6 mx-auto max-w-4xl"
      data-comments-fixture
    >
      <h1 className="type-title-xl mb-space-6">Proposal comments</h1>
      <ProposalComments id="20" detail={detail} />
    </div>
  );
}
export default function Fixture() {
  return (
    <AuthProvider service={service}>
      <Body />
    </AuthProvider>
  );
}
