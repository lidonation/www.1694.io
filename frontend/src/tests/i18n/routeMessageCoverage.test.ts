import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from 'vitest';
import * as clientMessages from '@/i18n/clientMessages';

// A client component whose namespace is not sent for its route renders
// "Message unavailable" instead of failing, so coverage is checked statically:
// every namespace a route's client tree translates must come from the shell or
// from a routeMessagesLayout / getRouteMessages scope that wraps the route.

const src = path.resolve(__dirname, '../..');
const app = path.join(src, 'app');
const extensions = ['.tsx', '.ts', '.jsx', '.js'];
const routeFiles = new Set([
  'page',
  'layout',
  'loading',
  'error',
  'not-found',
  'template',
  'default',
]);

type Parsed = { client: boolean; imports: string[]; namespaces: string[] };
const parsed = new Map<string, Parsed>();

function resolveImport(specifier: string, from: string) {
  let base: string;
  if (specifier.startsWith('@/')) base = path.join(src, specifier.slice(2));
  else if (specifier.startsWith('.'))
    base = path.resolve(path.dirname(from), specifier);
  else return undefined;
  const candidates = [
    base,
    ...extensions.map((ext) => base + ext),
    ...extensions.map((ext) => path.join(base, `index${ext}`)),
  ];
  return candidates.find(
    (file) =>
      extensions.includes(path.extname(file)) &&
      existsSync(file) &&
      statSync(file).isFile(),
  );
}

function namespaceOf(key: string) {
  return key.split('.')[0];
}

function parse(file: string): Parsed {
  const cached = parsed.get(file);
  if (cached) return cached;
  const source = readFileSync(file, 'utf8');
  const client = /^\s*['"]use client['"]/.test(source);
  const imports: string[] = [];
  const importPattern =
    /(?:import|export)\s+(?!type\s)(?:[^'";]*?\sfrom\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;
  for (const match of source.matchAll(importPattern)) {
    const resolved = resolveImport(match[1] ?? match[2], file);
    if (resolved) imports.push(resolved);
  }
  const namespaces = new Set<string>();
  for (const match of source.matchAll(/useTranslations\(([^)]*)\)/g)) {
    const argument = match[1].trim();
    const whole = /^['"`]([A-Za-z]\w*)[\w.]*['"`],?$/.exec(argument);
    if (whole) namespaces.add(whole[1]);
    // Each dotted branch of a conditional namespace.
    for (const literal of argument.matchAll(/['"`]([A-Za-z]\w*)\.[\w.]+['"`]/g))
      namespaces.add(literal[1]);
  }
  // A root translator (`useTranslations()`) names the namespace in each key.
  for (const match of source.matchAll(/(\w+)\s*=\s*useTranslations\(\s*\)/g)) {
    const call = new RegExp(
      `\\b${match[1]}(?:\\.(?:rich|markup|raw|has))?\\(\\s*['"\`]([A-Za-z]\\w*)\\.`,
      'g',
    );
    for (const key of source.matchAll(call))
      namespaces.add(namespaceOf(key[1]));
  }
  const result = { client, imports, namespaces: [...namespaces] };
  parsed.set(file, result);
  return result;
}

function clientNamespaces(entry: string) {
  const used = new Map<string, string>();
  const visited = new Map<string, boolean>();
  const stack: [string, boolean][] = [[entry, false]];
  while (stack.length) {
    const [file, inherited] = stack.pop()!;
    const { client: marked, imports, namespaces } = parse(file);
    const client = inherited || marked;
    const seen = visited.get(file);
    if (seen === true || seen === client) continue;
    visited.set(file, client);
    if (client)
      for (const namespace of namespaces)
        if (!used.has(namespace)) used.set(namespace, path.relative(src, file));
    for (const dependency of imports) stack.push([dependency, client]);
  }
  return used;
}

const namespaceGroups = clientMessages as unknown as Record<
  string,
  readonly string[] | undefined
>;

function groupNamespaces(name: string) {
  const group = namespaceGroups[name];
  if (!Array.isArray(group)) throw new Error(`Unknown namespace group ${name}`);
  return group;
}

function scopedNamespaces(file: string) {
  const source = readFileSync(file, 'utf8');
  const namespaces = new Set<string>();
  const scopes =
    /(?:routeMessagesLayout\(|getRouteMessages\(\s*\w+\s*,)\s*(?:\[([^\]]*)\]|(\w+))/g;
  for (const [, list, group] of source.matchAll(scopes)) {
    if (group) for (const name of groupNamespaces(group)) namespaces.add(name);
    for (const spread of (list ?? '').matchAll(/\.\.\.(\w+)/g))
      for (const name of groupNamespaces(spread[1])) namespaces.add(name);
    for (const name of (list ?? '').matchAll(/['"]([A-Za-z]\w*)['"]/g))
      namespaces.add(name[1]);
  }
  return namespaces;
}

function layoutIn(directory: string) {
  return extensions
    .map((ext) => path.join(directory, `layout${ext}`))
    .find((file) => existsSync(file));
}

function* routeEntries(directory: string): Generator<string> {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) yield* routeEntries(file);
    else if (
      extensions.includes(path.extname(entry.name)) &&
      routeFiles.has(path.basename(entry.name).split('.')[0])
    )
      yield file;
  }
}

test('every client translation namespace is sent for the route that renders it', () => {
  const gaps: string[] = [];
  for (const entry of routeEntries(app)) {
    const segments = path.relative(app, path.dirname(entry)).split(path.sep);
    const localeIndex = segments.indexOf('[locale]');
    if (localeIndex < 0) continue;
    const available = new Set<string>(clientMessages.shellNamespaces);
    for (let depth = localeIndex + 1; depth <= segments.length; depth += 1) {
      const layout = layoutIn(path.join(app, ...segments.slice(0, depth)));
      if (layout)
        for (const name of scopedNamespaces(layout)) available.add(name);
    }
    for (const name of scopedNamespaces(entry)) available.add(name);
    for (const [namespace, file] of clientNamespaces(entry))
      if (!available.has(namespace))
        gaps.push(`${path.relative(src, entry)}: ${namespace} (${file})`);
  }
  expect(gaps).toEqual([]);
});
