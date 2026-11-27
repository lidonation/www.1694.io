import { urls } from '@/constants/urls';

export function govToolBase(): URL | null {
  try {
    const url = new URL(urls.govToolUrl);
    return ['https:', 'http:'].includes(url.protocol) ? url : null;
  } catch {
    return null;
  }
}

/** GovTool resolves an action from its CIP-129 id (`gov_action1…`) alone. */
export function govToolActionUrl(id: string): string | undefined {
  const base = govToolBase();
  if (!base) return undefined;
  base.pathname = `${base.pathname.replace(/\/$/, '')}/governance_actions/${encodeURIComponent(id)}`;
  base.search = '';
  base.hash = '';
  return base.href;
}
