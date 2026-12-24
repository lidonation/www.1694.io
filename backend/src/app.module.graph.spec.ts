import 'reflect-metadata';
import { MODULE_METADATA } from '@nestjs/common/constants';
import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.CARDANO_API_URL ??= 'https://gateway.test';
  process.env.CARDANO_API_PROJECT_ID ??= 'test';
  process.env.CARDANO_NETWORK ??= 'preview';
  process.env.KOIOS_TREASURY_URL ??= 'https://koios.test/api';
});

import { AppModule } from './app.module';

type ImportEntry = { forwardRef?: () => unknown } | undefined;

const unwrap = (entry: ImportEntry): unknown =>
  typeof entry?.forwardRef === 'function' ? entry.forwardRef() : entry;

function walk(root: unknown) {
  const seen = new Set<unknown>();
  const broken: string[] = [];
  const visit = (mod: unknown, path: string[]) => {
    const dynamic = mod as { module?: object; imports?: ImportEntry[] };
    const target = dynamic.module ?? (mod as object);
    if (seen.has(target)) return;
    seen.add(target);
    const trail = [...path, (target as { name?: string }).name ?? '?'];
    const declared = (Reflect.getMetadata(MODULE_METADATA.IMPORTS, target) ??
      []) as ImportEntry[];
    [...declared, ...(dynamic.imports ?? [])].forEach((entry, index) => {
      const next = unwrap(entry);
      if (next === undefined)
        broken.push(`${trail.join(' -> ')} imports[${index}]`);
      else visit(next, trail);
    });
  };
  visit(root, []);
  return {
    broken,
    modules: [...seen].map((mod) => (mod as { name?: string }).name),
  };
}

describe('AppModule graph', () => {
  it('has no import that is undefined when the module loads', () => {
    expect(walk(AppModule).broken).toEqual([]);
  });

  it('loads no scheduler: recurring work runs in the queue backend', () => {
    const { modules } = walk(AppModule);
    expect(modules).toContain('NotificationsModule');
    expect(modules).not.toContain('ScheduleModule');
  });
});
