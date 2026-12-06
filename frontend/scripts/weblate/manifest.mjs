import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
export function catalogKeys(catalog, prefix = '') {
  return Object.entries(catalog).flatMap(([key, value]) => {
    const full = prefix ? `${prefix}.${key}` : key;
    return typeof value === 'string' ? [full] : catalogKeys(value, full);
  });
}
/** Catalog namespaces that make up the Notes UI; each must appear in a capture. */
export const notesNamespaces = [
  'profileNotes',
  'noteComposer',
  'noteDetail',
  'noteDraft',
  'noteDelete',
  'noteResponses',
];
export const governanceNamespaces = [
  'governanceActionRoutes',
  'governanceActionList',
  'governanceActionDetail',
  'governanceActionCards',
  'governanceActionStates',
  'governanceActionVoters',
  'governanceActionVotes',
];
export const proposalNamespaces = [
  'proposalFrame',
  'proposalToolbar',
  'proposalCards',
  'cycleFigures',
  'mandateAction',
  'proposalDetail',
  'proposalOnchain',
  'proposalDecision',
  'pollResponse',
  'proposalComments',
  'proposalGroups',
  'budgetFigures',
  'cycleSummary',
];
/** MBOs & Groups page namespaces; reviewers need each one in context (#536). */
export const mboNamespaces = [
  'mboRoutes',
  'mboDirectory',
  'mboDetail',
  'mboProcess',
];
export function validateManifest(manifest, catalog) {
  if (
    manifest.version !== 1 ||
    !Array.isArray(manifest.screenshots) ||
    !manifest.screenshots.length
  )
    throw new Error('Empty or unsupported screenshot manifest');
  const knownKeys = catalogKeys(catalog);
  const known = new Set(knownKeys);
  const names = new Set();
  const states = new Map();
  const covered = new Map([
    [375, new Set()],
    [1280, new Set()],
  ]);
  for (const image of manifest.screenshots) {
    if (
      ![375, 1280].includes(image.width) ||
      !/^1694-en-[a-z0-9-]+-(375|1280)$/.test(image.name) ||
      !image.name.endsWith(`-${image.width}`) ||
      names.has(image.name)
    )
      throw new Error(`Invalid or duplicate screenshot name: ${image.name}`);
    names.add(image.name);
    if (
      typeof image.file !== 'string' ||
      path.isAbsolute(image.file) ||
      image.file.split(/[\\/]/).includes('..') ||
      !image.file.endsWith('.png')
    )
      throw new Error('Unsafe screenshot path');
    if (
      !Array.isArray(image.keys) ||
      !image.keys.length ||
      new Set(image.keys).size !== image.keys.length
    )
      throw new Error(`Empty or duplicate keys: ${image.name}`);
    for (const key of image.keys) {
      if (!known.has(key)) throw new Error(`Unknown message key: ${key}`);
      covered.get(image.width).add(key);
    }
    const state = image.name.replace(/-(375|1280)$/, '');
    const widths = states.get(state) || new Set();
    widths.add(image.width);
    states.set(state, widths);
  }
  for (const [state, widths] of states)
    if (widths.size !== 2) throw new Error(`Missing paired width: ${state}`);
  const required = knownKeys.filter((key) =>
    /^(governanceReference|preferences)\./.test(key),
  );
  for (const [width, keys] of covered) {
    const missing = required.filter((key) => !keys.has(key));
    if (missing.length)
      throw new Error(`Missing ${width}px coverage: ${missing.join(', ')}`);
    for (const namespace of notesNamespaces) {
      const prefix = `${namespace}.`;
      if (
        knownKeys.some((key) => key.startsWith(prefix)) &&
        ![...keys].some((key) => key.startsWith(prefix))
      )
        throw new Error(`Missing Notes surface at ${width}px: ${namespace}`);
    }
    for (const namespace of governanceNamespaces) {
      const prefix = `${namespace}.`;
      if (
        knownKeys.some((key) => key.startsWith(prefix)) &&
        ![...keys].some((key) => key.startsWith(prefix))
      )
        throw new Error(
          `Missing governance surface at ${width}px: ${namespace}`,
        );
    }
    for (const namespace of proposalNamespaces) {
      const prefix = `${namespace}.`;
      if (
        knownKeys.some((key) => key.startsWith(prefix)) &&
        ![...keys].some((key) => key.startsWith(prefix))
      )
        throw new Error(`Missing proposal surface at ${width}px: ${namespace}`);
    }
    for (const namespace of mboNamespaces) {
      const prefix = `${namespace}.`;
      if (
        knownKeys.some((key) => key.startsWith(prefix)) &&
        ![...keys].some((key) => key.startsWith(prefix))
      )
        throw new Error(
          `Missing MBOs & Groups surface at ${width}px: ${namespace}`,
        );
    }
    if (![...keys].some((key) => key.startsWith('timeline.')))
      throw new Error(`No Timeline strings captured at ${width}px`);
  }
  return manifest;
}
export async function imageReader(directory) {
  const root = await realpath(directory);
  return async (file) => {
    const resolved = await realpath(path.resolve(root, file));
    if (!resolved.startsWith(`${root}${path.sep}`))
      throw new Error('Screenshot escapes manifest directory');
    const bytes = await readFile(resolved);
    if (
      !bytes
        .subarray(0, 8)
        .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    )
      throw new Error(`Invalid PNG: ${file}`);
    return bytes;
  };
}
