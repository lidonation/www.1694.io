import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export function localeRouteRoots(appDirectory: string): string[] {
  const locale = join(appDirectory, '[locale]');
  const roots = existsSync(locale) ? [locale] : [];
  for (const entry of readdirSync(appDirectory, { withFileTypes: true })) {
    if (entry.isDirectory() && entry.name.startsWith('('))
      roots.push(...localeRouteRoots(join(appDirectory, entry.name)));
  }
  return roots;
}
