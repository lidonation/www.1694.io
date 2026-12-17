'use client';
import { Button } from '@ui-sdk/react/button';
import type { ReactNode } from 'react';

export function ActionWorkspace({
  label,
  tiles,
  selected,
  onSelect,
  children,
}: {
  label: string;
  tiles: { id: string; title: string; meta: ReactNode; footer?: ReactNode }[];
  selected: string;
  onSelect: (id: string) => void;
  children: ReactNode;
}) {
  return (
    <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <nav
        aria-label={label}
        className="flex min-w-0 gap-3 overflow-auto p-1 lg:sticky lg:top-24 lg:max-h-[75dvh] lg:flex-col"
      >
        {tiles.map((tile) => (
          <Button
            key={tile.id}
            aria-pressed={selected === tile.id}
            onClick={() => onSelect(tile.id)}
            className="border-border-subtle bg-surface-raised rounded-large hover:border-action-primary hover:bg-surface-sunken aria-pressed:border-action-primary aria-pressed:bg-action-primary/10 flex w-4/5 shrink-0 cursor-pointer flex-col gap-2 border p-4 text-start wrap-anywhere lg:w-full"
          >
            <span className="type-caption text-text-secondary">
              {tile.meta}
            </span>
            <strong>
              {selected === tile.id && <span aria-hidden="true">▸ </span>}
              {tile.title}
            </strong>
            {tile.footer}
          </Button>
        ))}
      </nav>
      <article className="border-border-subtle rounded-large bg-surface-raised flex min-w-0 flex-col gap-4 border p-5 wrap-anywhere">
        {children}
      </article>
    </div>
  );
}
