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
    expect(readFileSync(join(repository, path), 'utf8')).not.toMatch(
      /^import /m,
    );
  }
});
