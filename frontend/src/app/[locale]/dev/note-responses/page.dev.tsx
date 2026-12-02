'use client';
import { NextIntlClientProvider } from 'next-intl';
import { AuthProvider, useAuth } from '@/context/authContext';
import { AuthenticationService } from '@/auth/authService';
import { setDraftOwner } from '@/lib/accountDrafts';
import { AuthMethod } from '../../../../../types/auth';
import { NoteReading } from '@/components/dreps/notes/NoteReading';
import common from '../../../../../messages/en.json';
import noteDetail from '../../../../../messages/note-detail.en.json';
import noteResponses from '../../../../../messages/note-responses.en.json';
class FixtureService extends AuthenticationService {
  override async reconnect() {
    setDraftOwner('stake_reader', 0);
    return {
      success: true,
      session: {
        stakeKey: 'stake_reader',
        loginMethod: AuthMethod.HOT_WALLET,
        expiresAt: '2030-01-01T00:00:00.000Z',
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
function FixtureBody() {
  const { isAuthenticated } = useAuth();
  if (!isAuthenticated) return null;
  return (
    <NextIntlClientProvider
      locale="en"
      timeZone="UTC"
      messages={{
        noteResponses,
        noteDetail,
        common: common.common,
        ui: common.ui,
      }}
    >
      <div
        data-response-fixture
        className="bg-surface-page text-text-primary min-h-screen p-4 md:p-8"
      >
        <NoteReading
          author={{ id: 'drep_author', profileId: 7, name: 'Ada Lovelace' }}
          note={{
            id: 8,
            author: { drepId: 7, voterId: 'drep_author' },
            title: 'A note about governance',
            content:
              'This note remains complete when its responses cannot load.',
            visibility: 'everyone',
            createdAt: '2026-11-20T00:00:00.000Z',
            editedAt: null,
            uploads: [],
            tag: [],
            links: [],
          }}
        />
      </div>
    </NextIntlClientProvider>
  );
}
export default function ResponseGallery() {
  return (
    <AuthProvider service={service}>
      <FixtureBody />
    </AuthProvider>
  );
}
