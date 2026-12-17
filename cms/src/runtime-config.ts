import { createHash, timingSafeEqual } from 'node:crypto';
import { isRuntimeNetwork, RUNTIME_CONFIG_SCHEMA, type RuntimeConfigRevision, type RuntimeNetwork } from './runtime-settings.contract';

/** The app network this CMS publishes runtime settings for, if enabled. */
export function runtimeNetwork(): RuntimeNetwork | undefined {
  const network = process.env.RUNTIME_CONFIG_NETWORK;
  return isRuntimeNetwork(network) ? network : undefined;
}

const digest = (value: string) => createHash('sha256').update(value).digest();

/** Constant-time bearer check against the shared app read token. */
export function authorizedReader(authorization: string | null): boolean {
  const token = process.env.RUNTIME_CONFIG_READ_TOKEN ?? '';
  if (token.length < 32 || !authorization?.startsWith('Bearer ')) return false;
  return timingSafeEqual(digest(authorization.slice('Bearer '.length)), digest(token));
}

interface RevisionDoc {
  revision?: number | null;
  basedOn: number;
  environment?: string | null;
  reason: string;
  values: unknown;
  createdAt: string;
}

/** The exact projection the app validates; no actor, ids or extra fields. */
export function projectRevision(doc: RevisionDoc, network: RuntimeNetwork): RuntimeConfigRevision | null {
  if (typeof doc.revision !== 'number' || doc.environment !== network) return null;
  return {
    schema: RUNTIME_CONFIG_SCHEMA,
    environment: network,
    revision: doc.revision,
    basedOn: doc.basedOn,
    publishedAt: new Date(doc.createdAt).toISOString(),
    reason: doc.reason,
    values: doc.values as RuntimeConfigRevision['values'],
  };
}
