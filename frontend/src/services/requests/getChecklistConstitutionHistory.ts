import { CONFIGURED_NETWORK } from '@/constants/urls';
import { constitutionHistorySchema } from '@/lib/constitutionHistory';
import axiosInstance from '@/services/axiosInstance';

export async function getChecklistConstitutionHistory(signal: AbortSignal) {
  const { data } = await axiosInstance.get('/constitution', {
    signal,
    timeout: 5000,
  });
  const history = constitutionHistorySchema.parse(data);
  if (history.network !== CONFIGURED_NETWORK || !history.ledgerConstitution)
    throw new Error('Current Constitution could not be verified');
  return history;
}
