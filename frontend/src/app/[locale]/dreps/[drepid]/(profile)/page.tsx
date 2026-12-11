import { ProfilePageClient } from '@/components/profiles/ProfilePageClient';
import { CONFIGURED_NETWORK } from '@/constants/urls';

export default function Page() {
  // The history card uses the Preview epoch calendar and copy.
  return (
    <ProfilePageClient
      showVotingPowerHistory={CONFIGURED_NETWORK === 'preview'}
    />
  );
}
