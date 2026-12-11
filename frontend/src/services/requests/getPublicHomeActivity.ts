import { homeActivityResponse } from '@/lib/homeActivityResponse';
import { getPublicJson } from './getPublicJson';
import {
  HOME_ACTIVITY_LIMIT,
  HOME_DELEGATION_MIN_ADA,
  type ActivityPage,
} from '../../../types/activity';

export const getPublicHomeActivity = () =>
  getPublicJson<ActivityPage>('misc/activity', homeActivityResponse, {
    limit: String(HOME_ACTIVITY_LIMIT),
    minDelegationAda: String(HOME_DELEGATION_MIN_ADA),
  });
