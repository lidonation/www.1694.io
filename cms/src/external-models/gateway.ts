// Read-only chain views for the CMS, live from the Cardano gateway
// (docs/specs/cms-external-models.md). Nothing here is cached or stored.
import { ExternalModelError } from './errors';

export type Network = 'preview' | 'mainnet';
export interface GatewayConfig { url: string; projectId: string; network: Network }
export interface GatewayAnswer {
  source: 'dbsync' | 'compat';
  network: Network;
  history: 'verified' | 'unverified' | 'unknown';
  freshness: 'current' | 'stale' | 'unknown';
  epoch: number | null;
  block_height: number | null;
  updated_at: string | null;
  data: unknown;
  next_cursor: string | null;
}

const hex64 = /^[0-9a-f]{64}$/;
const uint = /^(0|[1-9][0-9]{0,8})$/;
const cursor = /^[A-Za-z0-9._~-]{1,1024}$/;
const word = /^[a-z_]{1,40}$/;
const bech32ish = /^[a-z0-9_]{1,130}$/;
const stake = /^stake(_test)?1[02-9ac-hj-np-z]{50,60}$/;
const proposalId = /^[0-9a-f]{64}#(0|[1-9][0-9]{0,3})$/;
const pathParams = { tx: hex64, index: uint, epoch: uint, stake } as const;
const queryParams: Record<string, RegExp> = {
  type: word, status: word, order: /^(asc|desc)$/, after: cursor, limit: /^([1-9]|[1-9][0-9]|100)$/,
  proposal: proposalId, voter_role: word, voter: bech32ish, epoch: uint, from: uint, to: uint,
};

type PathParam = keyof typeof pathParams;
interface View { path: string; query: string[]; list?: boolean; compat?: boolean }

// Paths name their parameters as {param}; only these routes can be reached.
export const gatewayViews = {
  tip: { path: '/api/v2/governance/tip', query: [] },
  proposals: { path: '/api/v2/governance/proposals', query: ['type', 'status', 'order', 'limit', 'after'], list: true },
  'proposal-metadata': { path: '/api/v0/governance/proposals/{tx}/{index}/metadata', query: [], compat: true },
  'proposal-tally': { path: '/api/v2/governance/proposals/{tx}/{index}/tally', query: [] },
  votes: { path: '/api/v2/governance/votes', query: ['proposal', 'voter_role', 'voter', 'limit', 'after'], list: true },
  dreps: { path: '/api/v2/governance/drep-distribution/{epoch}/dreps', query: ['limit', 'after'], list: true },
  'drep-distribution': { path: '/api/v2/governance/drep-distribution/{epoch}', query: [] },
  'stake-history': { path: '/api/v2/governance/stake/{stake}/history', query: ['limit', 'after'], list: true },
  'stake-delegations': { path: '/api/v2/governance/stake/{stake}/delegations', query: ['limit', 'after'], list: true },
  committee: { path: '/api/v2/governance/committee', query: ['epoch'] },
  treasury: { path: '/api/v2/governance/treasury', query: ['from', 'to'] },
  'treasury-withdrawals': { path: '/api/v2/governance/treasury/withdrawals', query: ['limit', 'after'], list: true },
} satisfies Record<string, View>;
export type GatewayView = keyof typeof gatewayViews;

const unavailable = () => new ExternalModelError('gateway_unavailable', 503, 'Chain data is unavailable from the gateway.');
const badRequest = (message: string) => new ExternalModelError('bad_request', 400, message);

export function gatewayConfig(env: Record<string, string | undefined> = process.env): GatewayConfig | null {
  const { CMS_GATEWAY_URL: url, CMS_GATEWAY_PROJECT_ID: projectId, RUNTIME_CONFIG_NETWORK: network } = env;
  if (!url && !projectId) return null;
  if (!url || !projectId) throw new Error('CMS gateway needs both CMS_GATEWAY_URL and CMS_GATEWAY_PROJECT_ID');
  if (network !== 'preview' && network !== 'mainnet') throw new Error('CMS gateway needs RUNTIME_CONFIG_NETWORK preview or mainnet');
  const parsed = URL.canParse(url) ? new URL(url) : null;
  if (!parsed || !/^https?:$/.test(parsed.protocol) || parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== '/')
    throw new Error('CMS gateway URL must be an HTTP(S) origin without credentials, path, query or fragment');
  return { url: parsed.origin, projectId, network };
}

export function isGatewayView(view: string): view is GatewayView {
  return Object.hasOwn(gatewayViews, view);
}

export function gatewayRequest(config: GatewayConfig, view: string, params: Record<string, string>): URL {
  if (!isGatewayView(view)) throw badRequest('Unknown chain view.');
  const spec: View = gatewayViews[view];
  const path = spec.path.replace(/\{(\w+)\}/g, (_, name: PathParam) => {
    const value = params[name];
    if (typeof value !== 'string' || !pathParams[name].test(value)) throw badRequest(`Invalid ${name}.`);
    return value;
  });
  const url = new URL(path, config.url);
  for (const name of spec.query) {
    const value = params[name];
    if (value === undefined || value === '') continue;
    if (!queryParams[name].test(value)) throw badRequest(`Invalid ${name}.`);
    url.searchParams.set(name, value);
  }
  return url;
}

const isUint = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;

// Mirrors the backend's gateway provenance check (backend/src/blockfrost/gateway-provenance.ts).
function nativeAnswer(value: unknown, network: Network, list: boolean): GatewayAnswer | null {
  if (!value || typeof value !== 'object') return null;
  const e = value as Record<string, unknown>;
  const valid = e.source === 'dbsync' && e.network === network && !!e.data && typeof e.data === 'object' &&
    Array.isArray(e.data) === list && isUint(e.epoch) && isUint(e.slot) &&
    (e.block_height === null || isUint(e.block_height)) &&
    typeof e.updated_at === 'string' && Number.isFinite(Date.parse(e.updated_at)) &&
    (e.history === 'verified' || e.history === 'unverified') && (e.freshness === 'current' || e.freshness === 'stale');
  const next = e.next_cursor ?? null;
  if (!valid || (next !== null && !(typeof next === 'string' && cursor.test(next)))) return null;
  return {
    source: 'dbsync', network, history: e.history as GatewayAnswer['history'], freshness: e.freshness as GatewayAnswer['freshness'],
    epoch: e.epoch as number, block_height: e.block_height as number | null, updated_at: e.updated_at as string,
    data: e.data, next_cursor: next,
  };
}

export async function readGateway(
  config: GatewayConfig, view: string, params: Record<string, string>, fetchImpl: typeof fetch = fetch,
): Promise<GatewayAnswer> {
  const url = gatewayRequest(config, view, params);
  const spec: View = gatewayViews[view as GatewayView];
  let response: Response;
  let body: unknown;
  try {
    response = await fetchImpl(url, {
      headers: { project_id: config.projectId, accept: 'application/json' },
      redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(5000),
    });
    if (response.status === 404) throw new ExternalModelError('not_found', 404, 'The gateway has no such record.');
    if (!response.ok) throw unavailable();
    body = await response.json();
  } catch (error) {
    throw error instanceof ExternalModelError ? error : unavailable();
  }
  if (spec.compat) {
    if (!body || typeof body !== 'object') throw unavailable();
    return {
      source: 'compat', network: config.network, history: 'unknown', freshness: 'unknown',
      epoch: null, block_height: null, updated_at: null, data: body, next_cursor: null,
    };
  }
  return nativeAnswer(body, config.network, !!spec.list) ?? (() => { throw unavailable(); })();
}
