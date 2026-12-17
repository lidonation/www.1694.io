import { isRuntimeSettingEnabled } from '@/lib/runtimeConfig.server';

export const entityClaimsEnabled = () =>
  isRuntimeSettingEnabled('entity-claim-entry');
