import axiosInstance from '../axiosInstance';
import {
  HOME_ACTIVITY_LIMIT,
  HOME_DELEGATION_MIN_ADA,
  type ActivityPage,
} from '../../../types/activity';

export async function getHomeActivity(): Promise<ActivityPage> {
  const { data } = await axiosInstance.get<ActivityPage>('misc/activity', {
    params: {
      limit: HOME_ACTIVITY_LIMIT,
      minDelegationAda: HOME_DELEGATION_MIN_ADA,
    },
  });
  return data;
}
