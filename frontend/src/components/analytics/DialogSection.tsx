import type { ReactNode } from 'react';

/** A labelled part of a donor naming dialog: caption heading, then its content. */
export function DialogSection({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <section className="gap-space-1 grid">
      <h3 className="type-caption text-text-secondary">{label}</h3>
      <div className="min-w-0">{children}</div>
    </section>
  );
}
