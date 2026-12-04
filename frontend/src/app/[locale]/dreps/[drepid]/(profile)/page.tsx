import { ProfilePageClient } from '@/components/profiles/ProfilePageClient';

export default function Page() {
  return (
    <ProfilePageClient
      showVotingPowerHistory={
        process.env.DREP_VOTING_POWER_HISTORY_ENABLED === 'true'
      }
    />
  );
}
