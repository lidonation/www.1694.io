import { getMessages } from 'next-intl/server';
import { NextIntlClientProvider } from 'next-intl';
import profileNotes from '../../../../../../../messages/profile-notes.en.json';
import { ProfileNotesTab } from '@/components/dreps/notes/ProfileNotesTab';
import { profileDisplayName } from '@/lib/drepDisplay';
import {
  loadPublicDRep,
  profileTabMetadata,
  type ProfileRouteParams,
} from '@/lib/profileMetadata';
import {
  getProfileNotes,
  loadProfileNotes,
  readNotesPage,
  SERVER_NOTES_PAGES,
  type ProfileNotesList,
} from '@/services/requests/getProfileNotes';

type PageProps = {
  params: ProfileRouteParams;
  searchParams?: Promise<{ page?: string | string[] }>;
};

export function generateMetadata({ params }: PageProps) {
  return profileTabMetadata(params, 'notes');
}

export default async function ProfileNotesPage({
  params,
  searchParams,
}: PageProps) {
  const [{ drepid, locale }, search] = await Promise.all([
    params,
    searchParams,
  ]);
  const messages = await getMessages();
  const result = await loadPublicDRep(drepid);
  const drep = result.status === 'found' ? result.drep : null;
  const id = drep?.drep_id;
  const profileId =
    id && Number.isSafeInteger(id) && id > 0 && id <= 2147483647 ? id : null;
  const requestedPage = readNotesPage(search?.page);
  let opening: ProfileNotesList | null = null;
  if (profileId !== null) {
    const signal = AbortSignal.timeout(5000);
    // No session data enters anonymous HTML or the Next route payload.
    opening = await loadProfileNotes(
      Math.min(requestedPage, SERVER_NOTES_PAGES),
      (cursor) => getProfileNotes(profileId, cursor, 'omit', signal),
    ).catch(() => null);
  }
  return (
    <NextIntlClientProvider
      locale={locale}
      timeZone="UTC"
      messages={{ ...messages, profileNotes }}
    >
      <ProfileNotesTab
        drepId={drep?.view || drepid}
        profileId={profileId}
        author={profileDisplayName(drep, drepid)}
        opening={opening}
        requestedPage={requestedPage}
      />
    </NextIntlClientProvider>
  );
}
