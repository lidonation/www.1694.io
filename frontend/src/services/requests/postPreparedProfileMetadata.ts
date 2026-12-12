import axiosInstance from '../axiosInstance';
import { urls } from '@/constants';

export async function postPreparedProfileMetadata(metadataText: string) {
  const { data } = await axiosInstance.post('/dreps/metadata/save', {
    metadataText,
  });
  if (
    !data?.content ||
    data.state === 'failed' ||
    data.state === 'unpinned' ||
    data.state === 'gc'
  )
    throw new Error('Metadata hosting failed');
  if (!urls.ipfsGateway) throw new Error('IPFS gateway unavailable');
  return `${urls.ipfsGateway}/ipfs/${data.content}`;
}
