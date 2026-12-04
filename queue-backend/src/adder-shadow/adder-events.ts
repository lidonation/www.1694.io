/** Normalized Adder (v0.47 schema 1) events used by the Preview-only shadow consumer (#557). */
export interface ChainPoint {
  slot: number;
  hash: string;
}
export interface BlockRef extends ChainPoint {
  number: number;
}
export interface Anchor {
  url: string | null;
  dataHash: string | null;
}
export interface ProposalItem {
  index: number;
  actionType: string;
  deposit: string;
  rewardAccount: string;
  actionData: unknown;
  anchor: Anchor;
}
export interface VoteItem {
  voterType: string;
  voterHash: string;
  voterId: string;
  govActionTxId: string;
  govActionIndex: number;
  vote: string;
  anchor: Anchor;
}
export interface DrepCertificateItem {
  certificateType: string;
  drepHash: string;
  drepId: string;
  deposit: string;
  anchor: Anchor;
}
export interface VoteDelegationItem {
  certificateType: string;
  stakeCredential: string;
  drepType: string;
  drepHash: string | null;
  drepId: string | null;
  poolKeyHash: string | null;
  deposit: string;
}
export interface CommitteeCertificateItem {
  certificateType: string;
  coldCredential: string;
  hotCredential: string | null;
  anchor: Anchor;
}
export interface GovernanceTx {
  txHash: string;
  txIndex: number;
  proposals: ProposalItem[];
  votes: VoteItem[];
  drepCertificates: DrepCertificateItem[];
  voteDelegations: VoteDelegationItem[];
  committeeCertificates: CommitteeCertificateItem[];
}
export type ChainEvent =
  | { kind: 'block'; block: BlockRef; transactionCount: number }
  | { kind: 'transaction'; block: BlockRef; txIndex: number; txHash: string }
  | { kind: 'governance'; block: BlockRef; tx: GovernanceTx }
  | { kind: 'rollback'; point: ChainPoint };
/** One source row: its durable position (Adder `arrival_id`) and the event. */
export interface SourceEvent {
  position: string;
  event: ChainEvent;
}
export const PREVIEW_NETWORK_MAGIC = 2;

export class AdderEventError extends Error {}

/**
 * JSON.parse that keeps integers beyond 2^53 exact. Adder encodes lovelace as JSON numbers,
 * so `deposit` and treasury amounts must never pass through a float.
 */
export function parseExactJson(text: string): unknown {
  return JSON.parse(
    text,
    (_key, value: unknown, context?: { source?: string }) => {
      const source = context?.source;
      const unsafeInteger =
        typeof value === 'number' &&
        !Number.isSafeInteger(value) &&
        source !== undefined &&
        /^-?\d+$/.test(source);
      return unsafeInteger ? source : value;
    },
  );
}

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const hex = (v: unknown, field: string, bytes?: number): string => {
  if (
    typeof v !== 'string' ||
    !/^[0-9a-f]*$/.test(v) ||
    (bytes !== undefined && v.length !== bytes * 2)
  )
    throw new AdderEventError(
      `${field} is not ${bytes === undefined ? 'hex' : `${bytes}-byte hex`}`,
    );
  return v;
};
const uint = (v: unknown, field: string): number => {
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0)
    throw new AdderEventError(`${field} is not a non-negative integer`);
  return v;
};
const lovelace = (v: unknown, field: string): string => {
  if (v === undefined || v === null) return '0';
  const text = typeof v === 'number' ? String(v) : v;
  if (typeof text !== 'string' || !/^\d+$/.test(text))
    throw new AdderEventError(`${field} is not a lovelace amount`);
  return text;
};
const str = (v: unknown, field: string): string => {
  if (typeof v !== 'string') throw new AdderEventError(`${field} is not text`);
  return v;
};
const text = (v: unknown): string | null =>
  typeof v === 'string' && v !== '' ? v : null;
const anchor = (v: unknown): Anchor =>
  isObject(v)
    ? { url: text(v.url), dataHash: text(v.dataHash) }
    : { url: null, dataHash: null };
const list = (v: unknown, field: string): Json[] => {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || !v.every(isObject))
    throw new AdderEventError(`${field} is not a list of objects`);
  return v;
};

function blockRef(context: Json, hash: unknown): BlockRef {
  return {
    slot: uint(context.slotNumber, 'slotNumber'),
    number: uint(context.blockNumber, 'blockNumber'),
    hash: hex(hash, 'blockHash', 32),
  };
}

function network(context: Json, magic: number) {
  if (context.networkMagic !== magic)
    throw new AdderEventError(
      `event network magic ${JSON.stringify(context.networkMagic)} is not ${magic}`,
    );
}

/** Maps one Adder `event_json` document to a chain event. Unknown types return null. */
export function toChainEvent(
  raw: unknown,
  networkMagic = PREVIEW_NETWORK_MAGIC,
): ChainEvent | null {
  if (!isObject(raw) || typeof raw.type !== 'string')
    throw new AdderEventError('event has no type');
  const payload = isObject(raw.payload) ? raw.payload : {};
  const context = isObject(raw.context) ? raw.context : {};
  switch (raw.type) {
    case 'input.rollback': {
      const slot = uint(payload.slotNumber, 'slotNumber');
      const hash = hex(payload.blockHash, 'blockHash');
      if (hash.length !== 0 && hash.length !== 64)
        throw new AdderEventError('rollback blockHash is not 32-byte hex');
      if ((hash === '') !== (slot === 0))
        throw new AdderEventError(
          'rollback origin must have slot 0 and no hash',
        );
      return { kind: 'rollback', point: { slot, hash } };
    }
    case 'input.block': {
      network(context, networkMagic);
      return {
        kind: 'block',
        block: blockRef(context, payload.blockHash),
        transactionCount: uint(payload.transactionCount, 'transactionCount'),
      };
    }
    case 'input.transaction': {
      network(context, networkMagic);
      return {
        kind: 'transaction',
        block: blockRef(context, payload.blockHash),
        txIndex: uint(context.transactionIdx, 'transactionIdx'),
        txHash: hex(context.transactionHash, 'transactionHash', 32),
      };
    }
    case 'input.governance': {
      network(context, networkMagic);
      return {
        kind: 'governance',
        block: blockRef(context, payload.blockHash),
        tx: {
          txHash: hex(context.transactionHash, 'transactionHash', 32),
          txIndex: uint(context.transactionIdx, 'transactionIdx'),
          proposals: list(payload.proposalProcedures, 'proposalProcedures').map(
            (p) => ({
              index: uint(p.index, 'proposal index'),
              actionType: str(p.actionType, 'actionType'),
              deposit: lovelace(p.deposit, 'proposal deposit'),
              rewardAccount: text(p.rewardAccount) ?? '',
              actionData: p.actionData ?? null,
              anchor: anchor(p.anchor),
            }),
          ),
          votes: list(payload.votingProcedures, 'votingProcedures').map(
            (v) => ({
              voterType: str(v.voterType, 'voterType'),
              voterHash: hex(v.voterHash, 'voterHash'),
              voterId: text(v.voterId) ?? '',
              govActionTxId: hex(v.govActionTxId, 'govActionTxId', 32),
              govActionIndex: uint(v.govActionIndex, 'govActionIndex'),
              vote: str(v.vote, 'vote'),
              anchor: anchor(v.anchor),
            }),
          ),
          drepCertificates: list(
            payload.drepCertificates,
            'drepCertificates',
          ).map((c) => ({
            certificateType: str(c.certificateType, 'certificateType'),
            drepHash: hex(c.drepHash, 'drepHash'),
            drepId: text(c.drepId) ?? '',
            deposit: lovelace(c.deposit, 'DRep deposit'),
            anchor: anchor(c.anchor),
          })),
          voteDelegations: list(
            payload.voteDelegationCertificates,
            'voteDelegationCertificates',
          ).map((c) => ({
            certificateType: str(c.certificateType, 'certificateType'),
            stakeCredential: hex(c.stakeCredential, 'stakeCredential'),
            drepType: str(c.drepType, 'drepType'),
            drepHash: text(c.drepHash),
            drepId: text(c.drepId),
            poolKeyHash: text(c.poolKeyHash),
            deposit: lovelace(c.deposit, 'delegation deposit'),
          })),
          committeeCertificates: list(
            payload.committeeCertificates,
            'committeeCertificates',
          ).map((c) => ({
            certificateType: str(c.certificateType, 'certificateType'),
            coldCredential: hex(c.coldCredential, 'coldCredential'),
            hotCredential: text(c.hotCredential),
            anchor: anchor(c.anchor),
          })),
        },
      };
    }
    default:
      return null;
  }
}
