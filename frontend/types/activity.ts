import { HOME_DELEGATION_MIN_ADA } from '../../backend/src/activity/activity.types';
export {
  HOME_DELEGATION_MIN_ADA,
  type ActivityItem,
  type ActivityPage,
  type ActivityFigures,
} from '../../backend/src/activity/activity.types';

export const HOME_ACTIVITY_LIMIT = 7;

export const homeActivityQueryKey = [
  'home-activity',
  HOME_ACTIVITY_LIMIT,
  HOME_DELEGATION_MIN_ADA,
] as const;
