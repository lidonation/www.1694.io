import axiosInstance from '../axiosInstance';
import { ipfsRationaleUrl } from '@/lib/votingCenterRationale';
import type { RationaleScope } from '@/lib/votingCenterRationale.types';

export async function publishVotingCenterRationale(
  { credential, actionRef, role }: RationaleScope,
  metadataText: string,
  signal?: AbortSignal,
) {
  const { data } = await axiosInstance.post(
    `/voting-center/actions/${encodeURIComponent(actionRef)}/rationale`,
    { credential, metadataText, ...(role && { role }) },
    { signal, timeout: 125_000 },
  );
  return ipfsRationaleUrl.parse(data?.url);
}
