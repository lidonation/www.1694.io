import { earlyTreasuryPath } from '@/lib/analyticsAddress';
import { actionTypesPath } from '@/lib/governanceActionTypes';
import { publicCanonical, type PublicMetadataPath } from '@/lib/publicMetadata';
import { isRuntimeSettingEnabled } from '@/lib/runtimeConfig.server';

export const dynamic = 'force-dynamic';

const link = (name: string, path: PublicMetadataPath, about: string) =>
  `- [${name}](${publicCanonical('en', path)}): ${about}`;

/** What an AI agent should know first about the site: https://llmstxt.org. */
export async function GET() {
  const enabled = await isRuntimeSettingEnabled('mcp-server');
  const text = [
    '# 1694.io',
    '',
    '> An independent public record of Cardano governance: DReps, governance actions, votes, budget proposals, surveys and the organisations that asked for treasury funds.',
    '',
    enabled
      ? 'An agent can read this data through an MCP server, without signing in. It is read-only: it cannot vote, sign or publish.'
      : 'The MCP server for AI agents is turned off right now. The pages below show the same public data.',
    '',
    '## For AI agents',
    '',
    link(
      'Connect your AI agent',
      '/learn/ai-agents',
      'server address, setup steps, tools, limits and privacy',
    ),
    link(
      '1694.io API',
      '/learn/api',
      'the same public data over HTTP for your own app, with every endpoint, the limits and the terms',
    ),
    '',
    '## Records',
    '',
    link('DRep directory', '/dreps/list', 'DReps and their voting power'),
    link(
      'On-chain actions',
      '/cardano-governance-actions',
      'governance actions and how they were voted on',
    ),
    link(
      'Surveys & Polls',
      '/cardano-governance-surveys',
      'surveys for Cardano voters and their results',
    ),
    link(
      'MBOs & Groups',
      '/cardano-mbos-groups',
      'groups that run Cardano funding',
    ),
    link(
      'Cardano Entities',
      '/cardano-treasury-funded-entities',
      'who asked for treasury funds and what they received',
    ),
    link(
      'Treasury payments before governance',
      earlyTreasuryPath,
      'what left the treasury from 2021 to 2024, before DReps could vote on it',
    ),
    '',
    '## Learn',
    '',
    link('About DReps', '/dreps', 'what a DRep does'),
    link(
      'Constitution',
      '/learn/cardano-governance-constitution',
      'the Cardano constitution in force',
    ),
    link(
      'CIP-1694',
      '/learn/cip-1694',
      'the proposal behind on-chain governance',
    ),
    link(
      'Governance action types',
      actionTypesPath,
      'what each type does, who votes on it and whether it takes effect on chain',
    ),
    '',
    '## Optional',
    '',
    link('Sitemap', '/sitemap', 'every main page'),
    '',
  ].join('\n');
  return new Response(text, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
