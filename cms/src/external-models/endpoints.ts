import type { Endpoint, PayloadRequest } from 'payload';
import { ExternalModelError } from './errors';
import { gatewayConfig, gatewayViews, readGateway } from './gateway';
import { offchainConfig, offchainViews, readOffchain } from './offchain';
import { staffRole } from '../policy';

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
const failure = ({ code, status, message }: ExternalModelError) => json({ code, message }, status);

// Read once so a half-configured deployment fails at start, not per request.
const chain = gatewayConfig();
const offchain = offchainConfig();

function operatorOnly(req: PayloadRequest) {
  if (!req.user) return json({ code: 'unauthorized', message: 'Sign in first.' }, 401);
  if (staffRole(req.user) !== 'operator') return json({ code: 'forbidden', message: 'Operators only.' }, 403);
  return null;
}

function params(req: PayloadRequest) {
  const url = new URL(req.url ?? '', 'http://cms.local');
  return Object.fromEntries([...url.searchParams].filter(([key]) => !key.startsWith('__')));
}

async function handle(req: PayloadRequest, read: () => Promise<unknown>) {
  const denied = operatorOnly(req);
  if (denied) return denied;
  try {
    return json(await read());
  } catch (error) {
    if (error instanceof ExternalModelError) return failure(error);
    throw error;
  }
}

const notConfigured = (what: string) => new ExternalModelError('not_configured', 503, `${what} is not configured for this deployment.`);

const readers: Endpoint[] = [
  {
    path: '/external-models', method: 'get',
    handler: (req) => handle(req, async () => ({
      chain: chain ? { network: chain.network, views: Object.keys(gatewayViews) } : null,
      offchain: offchain ? { views: Object.keys(offchainViews) } : null,
    })),
  },
  {
    path: '/external-models/chain/:view', method: 'get',
    handler: (req) => handle(req, async () => {
      if (!chain) throw notConfigured('The chain gateway');
      return readGateway(chain, String(req.routeParams?.view), params(req));
    }),
  },
  {
    path: '/external-models/offchain/:view', method: 'get',
    handler: (req) => handle(req, async () => {
      if (!offchain) throw notConfigured('The app database');
      return readOffchain(offchain, String(req.routeParams?.view), params(req));
    }),
  },
];

const readOnly = (method: Endpoint['method']): Endpoint[] => readers.map(({ path }) => ({
  path, method,
  handler: () => json({ code: 'method_not_allowed', message: 'External models are read-only.' }, 405),
}));

export const externalModelEndpoints: Endpoint[] = [
  ...readers, ...readOnly('post'), ...readOnly('put'), ...readOnly('patch'), ...readOnly('delete'),
];
