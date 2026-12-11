import type { ReactNode } from 'react';

const sectionTitleId = 'profile-section-title';

export function ProfileTabSection({
  title,
  children,
}: {
  title?: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={title ? sectionTitleId : undefined}
      className="min-w-0"
    >
      {title && (
        <h2 id={sectionTitleId} className="sr-only">
          {title}
        </h2>
      )}
      {children}
    </section>
  );
}
