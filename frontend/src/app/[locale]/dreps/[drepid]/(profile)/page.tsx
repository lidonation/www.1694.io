import { ProfilePageClient } from '@/components/profiles/ProfilePageClient';
import { CONFIGURED_NETWORK } from '@/constants/urls';

export default function Page() {
  // The history card uses the Preview epoch calendar and copy, so the server
  // flag cannot turn it on for any other network.
  return (
    <ProfilePageClient
      showVotingPowerHistory={
        CONFIGURED_NETWORK === 'preview' &&
        process.env.DREP_VOTING_POWER_HISTORY_ENABLED === 'true'
      }
    />
  );
}
