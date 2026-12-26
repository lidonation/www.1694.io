import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { expect, test } from 'vitest';

const frontend = resolve(__dirname, '../../..');
const repository = resolve(frontend, '..');
const sources = (directory: string): string[] =>
  readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (statSync(path).isDirectory())
      return name === 'tests' ? [] : sources(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });

const agentTools = 'packages/agent-tools/src/';

test('the frontend image and dev compose provide every shared file production code imports, and each is dependency-free', () => {
  const dockerfile = readFileSync(join(frontend, 'Dockerfile'), 'utf8');
  const compose = readFileSync(join(repository, 'docker-compose.yaml'), 'utf8');
  const imported = new Set<string>();
  for (const file of [
    ...sources(join(frontend, 'src')),
    ...sources(join(frontend, 'types')),
  ])
    for (const [, specifier] of readFileSync(file, 'utf8').matchAll(
      /from '((?:\.\.\/)+(?:backend\/src|packages)\/[^']+)'/g,
    ))
      imported.add(
        relative(repository, resolve(join(file, '..'), specifier)) + '.ts',
      );
  expect(imported.size).toBeGreaterThan(0);
  for (const path of imported) {
    expect(dockerfile).toContain(`COPY ${path} /${path}`);
    expect(compose).toContain(`./${path}:/${path}:ro`);
    // The catalogue has its own rule below.
    if (path.startsWith(agentTools)) continue;
    expect(readFileSync(join(repository, path), 'utf8')).not.toMatch(
      /^import /m,
    );
  }
});

test('the frontend image and dev compose provide the whole agent tools catalogue and the API filters it shares, which need only zod', () => {
  const dockerfile = readFileSync(join(frontend, 'Dockerfile'), 'utf8');
  const compose = readFileSync(join(repository, 'docker-compose.yaml'), 'utf8');
  const paths = readdirSync(join(repository, agentTools)).map(
    (name) => `${agentTools}${name}`,
  );
  // Grows with every file they import, so none of them can bring in NestJS.
  for (const path of paths) {
    expect(dockerfile).toContain(`COPY ${path} /${path}\n`);
    expect(compose).toContain(`./${path}:/${path}:ro\n`);
    for (const [, specifier] of readFileSync(
      join(repository, path),
      'utf8',
    ).matchAll(/(?:from |import\(?)\s*'([^']+)'/g))
      if (specifier !== 'zod') {
        const file = `${relative(
          repository,
          resolve(join(repository, path), '..', specifier),
        )}.ts`;
        expect(file).toMatch(/^packages\/(agent-tools|governance-core)\/src\//);
        if (!paths.includes(file)) paths.push(file);
      }
  }
});
