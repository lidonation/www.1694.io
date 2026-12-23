import type { HttpService } from '@nestjs/axios';
import type { ConfigService } from '@nestjs/config';
import { lastValueFrom } from 'rxjs';

export interface ClusterConfig {
  apiUrl: string;
  username: string;
  password: string;
}

export const IPFS_REQUEST = { timeout: 30_000, maxRedirects: 0 };
/** Every cluster peer keeps a copy. */
export const IPFS_REPLICATION = {
  'replication-min': '-1',
  'replication-max': '-1',
};

export function ipfsBaseUrl(value: string, kind: string): string {
  try {
    const url = new URL(value);
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      throw new Error();
    return url.toString().replace(/\/$/, '');
  } catch {
    throw new Error(`Invalid IPFS ${kind} URL`);
  }
}

/** The private cluster that keeps our files; null when none is configured. */
export function ipfsCluster(config: ConfigService): ClusterConfig | null {
  const apiUrl = config.get<string>('IPFS_CLUSTER_API_URL') || '';
  const username = config.get<string>('IPFS_CLUSTER_API_USER') || '';
  const password = config.get<string>('IPFS_CLUSTER_API_PASSWORD') || '';
  if ((apiUrl || username || password) && !(apiUrl && username && password))
    throw new Error('IPFS cluster requires URL, user and password together');
  return apiUrl
    ? { apiUrl: ipfsBaseUrl(apiUrl, 'cluster'), username, password }
    : null;
}

export async function clusterRequest<T>(
  http: HttpService,
  cluster: ClusterConfig,
  method: 'get' | 'post' | 'delete',
  path: string,
  data?: FormData,
  params?: Record<string, string>,
): Promise<T> {
  const url = new URL(`${cluster.apiUrl}${path}`);
  for (const [key, value] of Object.entries(params || {}))
    url.searchParams.set(key, value);
  const config = {
    ...IPFS_REQUEST,
    timeout:
      method === 'post' && path === '/add' ? 120_000 : IPFS_REQUEST.timeout,
    auth: { username: cluster.username, password: cluster.password },
  };
  const response = await lastValueFrom(
    method === 'post'
      ? http.post<T>(url.toString(), data, config)
      : http[method]<T>(url.toString(), config),
  );
  return response.data;
}

/** Adds and pins one file (`form` has a single `file` part). */
export async function addToCluster(
  http: HttpService,
  cluster: ClusterConfig,
  form: FormData,
): Promise<{ cid: string; name: string; size: number }> {
  const raw = await clusterRequest<
    { name: string; cid: string; size?: number }[]
  >(http, cluster, 'post', '/add', form, {
    'stream-channels': 'false',
    progress: 'false',
    ...IPFS_REPLICATION,
  });
  const result = Array.isArray(raw) && raw.length === 1 ? raw[0] : null;
  if (
    !result ||
    typeof result.cid !== 'string' ||
    !result.cid ||
    typeof result.name !== 'string' ||
    !Number.isSafeInteger(result.size ?? 0) ||
    (result.size ?? 0) < 0
  )
    throw new Error('Invalid cluster add response');
  return { cid: result.cid, name: result.name, size: result.size ?? 0 };
}
