export const HANDLE_ORIGINS = {
  mainnet: 'https://api.handle.me',
  preview: 'https://preview.api.handle.me',
} as const;

export type HandleNetwork = keyof typeof HANDLE_ORIGINS;

/** Shelley bech32 shape accepted by the Handle API (no Byron or pointer forms). */
export const HANDLE_ADDRESS = /^(addr|stake)(_test)?1[0-9a-z]{1,118}$/;

export function handleNetworkId(network: HandleNetwork): 0 | 1 {
  return network === 'mainnet' ? 1 : 0;
}

export function isHandleNetwork(value: unknown): value is HandleNetwork {
  return value === 'mainnet' || value === 'preview';
}

/** An origin only: https, or plain http to an in-cluster service (#786). */
function selfHostedOrigin(value: string): string {
  let url: URL | undefined;
  try {
    url = new URL(value);
  } catch {
    url = undefined;
  }
  const inCluster =
    url?.protocol === 'http:' && url.hostname.endsWith('.svc.cluster.local');
  if (
    !url ||
    (url.protocol !== 'https:' && !inCluster) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== '/' ||
    value.includes('?') ||
    value.includes('#')
  )
    throw new Error(
      'ADA_HANDLE_API_URL must be an https origin or an http *.svc.cluster.local origin',
    );
  return url.origin;
}

/** Shared runtime switch so the client and queue can never disagree. */
export function handleRuntime(config: { get<T>(key: string): T | undefined }): {
  enabled: boolean;
  network?: HandleNetwork;
  origin?: string;
  selfHosted: boolean;
} {
  const enabled = config.get<string>('ADA_HANDLE_ENABLED');
  if (enabled && enabled !== 'true' && enabled !== 'false') {
    throw new Error('ADA_HANDLE_ENABLED must be true or false');
  }
  const raw = config.get<unknown>('CARDANO_NETWORK');
  const network = isHandleNetwork(raw) ? raw : undefined;
  const custom = config.get<string>('ADA_HANDLE_API_URL');
  const selfHosted = Boolean(custom);
  return {
    enabled: enabled === 'true',
    network,
    origin: custom
      ? selfHostedOrigin(custom)
      : network && HANDLE_ORIGINS[network],
    selfHosted,
  };
}

export type HandleFailure =
  | 'disabled'
  | 'invalid_identifier'
  | 'busy'
  | 'queue_unavailable'
  | 'catching_up'
  | 'rate_limited'
  | 'timeout'
  | 'upstream'
  | 'malformed';

/** Only not_found represents a confirmed upstream miss. */
export type HandleResult<T> =
  | { kind: 'found'; value: T }
  | { kind: 'not_found' }
  | { kind: 'unavailable'; reason: HandleFailure };
