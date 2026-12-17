import type { RuntimeConfigService } from './runtime-config.service';
import { runtimeSetting } from './runtime-settings.contract';

export function runtimeFixture(config: {
  get(key: string): unknown;
}): Pick<RuntimeConfigService, 'isEnabled'> {
  const env = new Proxy({}, { get: (_target, key) => config.get(String(key)) });
  return {
    isEnabled: (id) =>
      runtimeSetting(id)?.baseline(
        env,
        config.get('CARDANO_NETWORK') === 'mainnet' ? 'mainnet' : 'preview',
      ) ?? false,
  };
}
