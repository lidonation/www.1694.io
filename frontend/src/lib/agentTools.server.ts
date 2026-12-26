import { isRuntimeSettingEnabled } from '@/lib/runtimeConfig.server';

export const agentToolsEnabled = () => isRuntimeSettingEnabled('agent-tools');

/**
 * The token that turns on Chrome's WebMCP trial for this site, or null when
 * the deployment has none or the tools are off. A value that no header can
 * carry counts as none, because setting it would fail every page.
 */
export async function webMcpTrialToken(): Promise<string | null> {
  const token = process.env.WEBMCP_ORIGIN_TRIAL_TOKEN?.trim();
  if (!token || !/^[A-Za-z0-9+/=]+$/.test(token)) return null;
  return (await agentToolsEnabled()) ? token : null;
}
