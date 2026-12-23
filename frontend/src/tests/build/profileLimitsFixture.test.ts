import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import ts from 'typescript';
import { expect, test } from 'vitest';
import { PROFILE_LIMITS } from '../fixtures/profileLimits';

const frontend = resolve(__dirname, '../../..');
const common = resolve(frontend, '../backend/src/common');
// The backend's `shared` folder is a build-time copy of this package, not in git.
const shared = resolve(frontend, '../packages/action-surveys/src');

// The backend policy is compiled from source rather than imported: a static
// import would break `next build`'s type check in the frontend image, which has
// no backend tree, and Vite refuses to load files outside the frontend.
function loadBackend(name: string): Record<string, unknown> {
  const copied = name.match(/^\.\.\/action-surveys\/shared\/(.+)$/)?.[1];
  const source = copied ? join(shared, copied) : join(common, name);
  const { outputText } = ts.transpileModule(
    readFileSync(`${source}.ts`, 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS } },
  );
  const loaded = { exports: {} as Record<string, unknown> };
  new Function('exports', 'require', 'module', outputText)(
    loaded.exports,
    (specifier: string) => loadBackend(specifier.replace(/^\.\//, '')),
    loaded,
  );
  return loaded.exports;
}

test('the frontend test copy of the profile limits matches the backend policy', () => {
  expect(PROFILE_LIMITS).toEqual(loadBackend('profile-limits').PROFILE_LIMITS);
});

test('frontend sources and tests never import backend profile limits directly', () => {
  const files = (directory: string): string[] =>
    readdirSync(directory).flatMap((name) => {
      const path = join(directory, name);
      if (statSync(path).isDirectory()) return files(path);
      return /\.(ts|tsx)$/.test(name) ? [path] : [];
    });
  const direct = new RegExp(
    String.raw`['"](?:\.\./)+backend/src/common/` + 'profile-limits' + `['"]`,
  );
  const offenders = files(join(frontend, 'src')).filter((file) =>
    direct.test(readFileSync(file, 'utf8')),
  );
  expect(offenders).toEqual([]);
});
