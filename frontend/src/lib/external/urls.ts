import { bech32 } from 'bech32';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import { externalConfig } from './config';
import type {
  ActionId,
  Explorer,
  ExplorerKind,
  ExternalKind,
  ExternalOptions,
  GovernanceOptions,
  Handoff,
  LinkId,
  Network,
} from './types';

function explorerFor(
  kind: ExplorerKind,
  explorer: Explorer = 'cardanoscan',
  network: Network = CONFIGURED_NETWORK,
) {
  const selected = externalConfig.explorers[explorer];
  return selected.paths[network][kind]
    ? selected
    : externalConfig.explorers.cardanoscan;
}

/** True when the URL's parsed hostname is a configured mainnet GovTool or explorer host. */
export function isMainnetUrl(url: string): boolean {
  try {
    const { hostname } = new URL(url);
    return [
      externalConfig.govtool.mainnet,
      ...Object.values(externalConfig.explorers).map(
        (explorer) => explorer.hosts.mainnet,
      ),
    ].some((host) => new URL(host).hostname === hostname);
  } catch {
    return false;
  }
}

export function explorerDestination(
  kind: ExplorerKind,
  explorer?: Explorer,
  network?: Network,
) {
  return explorerFor(kind, explorer, network).name;
}

export function actionParts(input: LinkId): Required<ActionId> {
  const value = typeof input === 'string' ? { id: input } : input;
  let { id, txHash = '', index } = value;
  if (id.startsWith('gov_action1')) {
    const decoded = bech32.decode(id, 120);
    const bytes = bech32.fromWords(decoded.words);
    if (bytes.length !== 33 && bytes.length !== 34)
      throw new Error('Invalid governance action ID');
    txHash = bytes
      .slice(0, 32)
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('');
    index = bytes.slice(32).reduce((n, byte) => n * 256 + byte, 0);
  } else if (/^[a-fA-F0-9]{66}([a-fA-F0-9]{2})?$/.test(id)) {
    txHash = id.slice(0, 64);
    index = parseInt(id.slice(64), 16);
    id = txHash;
  } else if (id.includes('#')) {
    const [hash, suffix] = id.split('#');
    txHash ||= hash;
    index ??= Number(suffix);
    id = hash;
  }
  index ??= 0;
  if (!Number.isInteger(index) || index < 0 || index > 0xffff)
    throw new Error('Invalid governance action index');
  return { id, txHash: txHash || id, index };
}

function indexHex(index: number) {
  return index.toString(16).padStart(index > 255 ? 4 : 2, '0');
}

function actionKey(input: LinkId) {
  const { txHash, index } = actionParts(input);
  return `${txHash}#${index}`;
}

/** CIP-129 bech32 ID of a governance action; `hash#index` when the hash is not one. */
export function canonicalActionId(input: LinkId): string {
  const { txHash, index } = actionParts(input);
  if (!/^[a-fA-F0-9]{64}$/.test(txHash)) return actionKey(input);
  const bytes = Array.from((txHash + indexHex(index)).match(/../g)!, (byte) =>
    parseInt(byte, 16),
  );
  return bech32.encode('gov_action', bech32.toWords(bytes), 120);
}

const isExplorerKind = (kind: ExternalKind): kind is ExplorerKind =>
  kind === 'transaction' ||
  kind === 'stakeAddress' ||
  kind === 'address' ||
  kind === 'drep';

export function externalUrl(
  kind: ExternalKind,
  input: LinkId = '',
  {
    network = CONFIGURED_NETWORK,
    explorer = 'cardanoscan',
  }: ExternalOptions = {},
): string {
  const id = typeof input === 'string' ? input : input.id;
  if (isExplorerKind(kind)) {
    const config = explorerFor(kind, explorer, network);
    return `${config.hosts[network]}${config.paths[network][kind]}${encodeURIComponent(id)}`;
  }
  const govtool = externalConfig.govtool[network];
  const paths = externalConfig.govtoolPaths;
  if (kind === 'govtoolHome') return `${govtool}${paths.home}`;
  if (kind === 'registerDrep') return `${govtool}${paths.registerDrep}`;
  if (kind === 'proposalDiscussion') return `${govtool}${paths.discussion}`;
  const action = actionParts(input);
  if (kind === 'internalAction')
    return `${externalConfig.internalActionPath}${encodeURIComponent(canonicalActionId(input))}`;
  if (kind === 'adastatAction') {
    return `${externalConfig.explorers.adastat.hosts[network]}${externalConfig.adastatActionPath}${encodeURIComponent(action.txHash + indexHex(action.index))}`;
  }
  return `${govtool}${paths.action}${encodeURIComponent(action.id)}${action.id.startsWith('gov_action1') ? '' : `#${action.index}`}`;
}

export function externalHandoff(
  kind: ExternalKind,
  id: LinkId = '',
  options: ExternalOptions = {},
): Handoff {
  let destination = 'GovTool';
  if (isExplorerKind(kind))
    destination = explorerDestination(kind, options.explorer, options.network);
  else if (kind === 'internalAction') destination = '1694.io';
  else if (kind === 'adastatAction') destination = 'AdaStat';
  return {
    href: externalUrl(kind, id, options),
    destination,
    external: kind !== 'internalAction',
    govtoolOnly: [
      'govtoolHome',
      'registerDrep',
      'proposalDiscussion',
      'vote',
    ].includes(kind),
  };
}

export function governanceActionLinks(
  id: LinkId,
  {
    view = '1694',
    single = false,
    currentActionId,
    internalPageAvailable = externalConfig.internalPageAvailable,
    ...options
  }: GovernanceOptions = {},
): Handoff[] {
  try {
    if (!(typeof id === 'string' ? id : id.id)) return [];
    actionParts(id);
    if (currentActionId) actionParts(currentActionId);
  } catch {
    return [];
  }
  const govtool = () => externalHandoff('govtoolAction', id, options);
  const adastat = () => externalHandoff('adastatAction', id, options);
  if (!internalPageAvailable)
    return single ? [govtool()] : [govtool(), adastat()];
  const ownPage =
    currentActionId !== undefined &&
    actionKey(currentActionId) === actionKey(id);
  const internal = externalHandoff('internalAction', id, options);
  let chosen = internal;
  if (view === 'govtool') chosen = govtool();
  if (view === 'adastat') chosen = adastat();
  if (single) return ownPage && view === '1694' ? [] : [chosen];
  return [...(ownPage ? [] : [internal]), ...(view === '1694' ? [] : [chosen])];
}

export function transactionExplorerUrl(
  hash: string,
  network: Network = CONFIGURED_NETWORK,
): string {
  return externalUrl('transaction', hash, { network });
}
