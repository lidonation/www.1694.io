import { themeInitScript } from '@/lib/theme/bootstrap';
import { ServerInsertedScript } from './ServerInsertedScript';

export function ThemeInitScript() {
  return <ServerInsertedScript html={themeInitScript} />;
}
