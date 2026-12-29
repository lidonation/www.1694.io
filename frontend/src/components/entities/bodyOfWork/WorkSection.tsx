import { useId, type ReactNode } from 'react';

export function WorkSection({
  name,
  title,
  children,
}: {
  name: string;
  title: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      data-work-section={name}
      className="gap-space-4 flex min-w-0 flex-col items-start *:max-w-full"
    >
      <h2 id={id} className="type-title-md">
        {title}
      </h2>
      {children}
    </section>
  );
}
