import type {
  ConstitutionHistory,
  ConstitutionRowStatus,
  ConstitutionVersion,
  ConstitutionView,
} from './constitutionHistory';
import type { ConstitutionDocument } from '@/services/requests/getConstitutionText';
import { headerDestinations } from '@/components/layout/header.types';

export const constitutionPath = headerDestinations.constitution;
export const constitutionTextId = 'the-constitution';
export const constitutionHistoryId = 'version-history';
export const constitutionGuardrailsId = 'guardrails';

/** Guardrails' Script on GitHub: the source of the script every version has used, pinned to a commit. */
export const guardrailsScriptSource =
  'https://github.com/IntersectMBO/cardano-constitution/tree/3d4c0d9cc76ee4a4b02cc9742bd4d92bc408ffe2/cardano-constitution-1';

export function constitutionCompareHref(from: string, to: string) {
  return `${constitutionPath}?${new URLSearchParams({ from, to })}`;
}

export function shortIdentifier(id: string) {
  return id.length > 23 ? `${id.slice(0, 15)}…${id.slice(-8)}` : id;
}

export function constitutionEpochDate(
  network: ConstitutionHistory['network'],
  epoch: number,
) {
  // Mainnet uses five days per Shelley epoch; Preview uses one day from genesis.
  const day = 86_400_000;
  return new Date(
    network === 'mainnet'
      ? Date.UTC(2020, 6, 29, 21, 44, 51) + (epoch - 208) * 5 * day
      : Date.UTC(2022, 9, 25) + epoch * day,
  );
}

/** The version the one in force replaced: the default From of a comparison. */
export function replacedVersion(
  history: ConstitutionHistory,
  current: ConstitutionVersion | undefined,
) {
  const entered = current?.enteredForceEpoch;
  if (entered == null) return undefined;
  return history.versions.find(
    ({ status, leftForceEpoch }) =>
      status === 'replaced' && leftForceEpoch === entered - 1,
  );
}

/** Version history's Compare box starts on the version in force against the one it replaced; nothing when the ledger has not confirmed one (spec 13 §7.1 item 3). */
export function compareDefaults(
  history: ConstitutionHistory,
  view: ConstitutionView,
) {
  const current = history.versions.find(({ id }) => id === view.currentId);
  return {
    from: replacedVersion(history, current)?.id ?? null,
    to: current?.id ?? null,
  };
}

export type HistoryLine =
  | { key: 'hInForce' | 'hEntered'; e: number }
  | { key: 'hReplaced' | 'hInterim' | 'hNotRatified'; a: number; b: number }
  | { key: 'hProposed'; a: number };

/** The one line of epochs under a version in Version history and in the pickers. */
export function historyLine(
  version: ConstitutionVersion,
  status: ConstitutionRowStatus,
): HistoryLine | null {
  const entered = version.enteredForceEpoch;
  const left = version.leftForceEpoch;
  const submitted = version.submittedEpoch;
  if (status === 'in_force' || status === 'unconfirmed')
    return entered === null
      ? null
      : { key: status === 'in_force' ? 'hInForce' : 'hEntered', e: entered };
  if (status === 'replaced')
    return entered === null || left === null
      ? null
      : {
          key: version.id === 'interim' ? 'hInterim' : 'hReplaced',
          a: entered,
          b: left,
        };
  if (submitted === null) return null;
  if (status === 'not_ratified' && version.expiryEpoch !== null)
    return { key: 'hNotRatified', a: submitted, b: version.expiryEpoch };
  return { key: 'hProposed', a: submitted };
}

/**
 * "The same script since epoch …": the first epoch of the unbroken run of
 * enacted versions that kept this script, up to the version shown.
 */
export function guardrailsScriptSince(
  history: ConstitutionHistory,
  version: ConstitutionVersion,
) {
  const hash = version.guardrailsScriptHash;
  if (!hash) return null;
  const enacted = history.versions
    .filter(
      (item): item is ConstitutionVersion & { enteredForceEpoch: number } =>
        item.enteredForceEpoch !== null,
    )
    .sort((a, b) => a.enteredForceEpoch - b.enteredForceEpoch);
  const until = version.enteredForceEpoch ?? Number.POSITIVE_INFINITY;
  let end = enacted.findLastIndex(
    (item) =>
      item.enteredForceEpoch <= until && item.guardrailsScriptHash === hash,
  );
  if (end < 0) return null;
  while (end > 0 && enacted[end - 1].guardrailsScriptHash === hash) end -= 1;
  return {
    epoch: enacted[end].enteredForceEpoch,
    // A version without a script did not keep it, so it breaks "every version".
    keptByAll: history.versions.every(
      (item) => item.guardrailsScriptHash === hash,
    ),
  };
}

export function shortHash(hash: string) {
  return hash.length > 19 ? `${hash.slice(0, 10)}…${hash.slice(-6)}` : hash;
}

/** Appendix I of the text, for Guardrails' Read Appendix I. */
export function appendixOneSlug(
  document: ConstitutionDocument | null | undefined,
) {
  return document?.parts.find(({ label }) => /^appendix i$/i.test(label.trim()))
    ?.slug;
}
