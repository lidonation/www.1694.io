import { GovernanceActionError } from '@/components/governance/GovernanceActionError';
export default function NotFound() {
  return <GovernanceActionError status={404} />;
}
