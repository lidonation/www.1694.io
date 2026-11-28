'use client';
import { useState, useEffect } from 'react';
import type { CipHeading } from '@/lib/cip1694/types';
import { focusRing } from '@/components/ui/classes';

function ContentsLink({
  heading,
  activeId,
  onSelect,
}: {
  heading: CipHeading;
  activeId: string;
  onSelect: (id: string) => void;
}) {
  return (
    <a
      href={`#${heading.id}`}
      onClick={() => onSelect(heading.id)}
      aria-current={activeId === heading.id ? 'location' : undefined}
      className={`type-body-small text-text-secondary hover:text-action-primary aria-[current=location]:text-action-primary block rounded px-2 py-1.5 wrap-anywhere ${focusRing}`}
    >
      {heading.text}
    </a>
  );
}

/** `headings` are the contents entries (see contentsHeadings), h2s with nested h3s. */
export default function TableOfContents({
  headings,
  label,
}: {
  headings: CipHeading[];
  label: string;
}) {
  const groups: { heading: CipHeading; children: CipHeading[] }[] = [];
  for (const heading of headings) {
    if (heading.depth === 2) groups.push({ heading, children: [] });
    else groups.at(-1)?.children.push(heading);
  }
  const [activeId, setActiveId] = useState('');
  useEffect(() => {
    let frame = 0;
    const update = () => {
      // Streaming can replace nodes while keeping the same heading IDs.
      const elements = headings.flatMap((heading) => {
        const element = document.getElementById(heading.id);
        return element && element.getBoundingClientRect().height > 0
          ? [element]
          : [];
      });
      const current =
        elements
          .filter((element) => element.getBoundingClientRect().top <= 160)
          .at(-1) ?? elements[0];
      if (current) setActiveId(current.id);
    };
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    const observer = new MutationObserver(onScroll);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [headings]);
  return (
    <nav
      aria-label={label}
      className="cip-contents rounded-medium border-border-subtle bg-surface-raised border p-4"
    >
      <p className="type-label text-text-primary mb-3">{label}</p>
      <ul className="flex flex-col gap-1">
        {groups.map(({ heading, children }) => (
          <li key={heading.id}>
            <ContentsLink
              heading={heading}
              activeId={activeId}
              onSelect={setActiveId}
            />
            {children.length ? (
              <ul className="ms-4 flex flex-col gap-1">
                {children.map((child) => (
                  <li key={child.id}>
                    <ContentsLink
                      heading={child}
                      activeId={activeId}
                      onSelect={setActiveId}
                    />
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ul>
    </nav>
  );
}
