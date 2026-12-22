import { useSettings, useSetting } from '@/hooks/useSettings';
import { aiModelSetting } from '@/lib/settings/definitions';

export function useAiModel(network: number, role: string, credential: string) {
  const settings = useSettings();
  const setting = aiModelSetting(network, role, credential);
  const [model, setModel] = useSetting(setting);
  return [
    model,
    (next: string | null) =>
      next === null ? settings.reset(setting) : setModel(next),
  ] as const;
}
