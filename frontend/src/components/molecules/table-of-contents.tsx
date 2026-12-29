'use client';
import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
} from '@ui-sdk/react/accordion';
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
      lang={heading.lang}
      onClick={() => onSelect(heading.id)}
      aria-current={activeId === heading.id ? 'location' : undefined}
      className={`type-body-small text-text-secondary hover:text-action-primary aria-[current=location]:text-action-primary px-space-2 py-space-2 rounded-small block wrap-anywhere ${focusRing}`}
    >
      {heading.text}
    </a>
  );
}

/** `headings` are the contents entries (see contentsHeadings), h2s with nested h3s. */
export default function TableOfContents({
  headings,
  label,
  mobileDisclosure = false,
}: {
  headings: CipHeading[];
  label: string;
  mobileDisclosure?: boolean;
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
  const items = (
    <ul className="gap-space-1 flex flex-col">
      {groups.map(({ heading, children }) => (
        <li key={heading.id}>
          <ContentsLink
            heading={heading}
            activeId={activeId}
            onSelect={setActiveId}
          />
          {children.length ? (
            <ul className="ms-space-4 gap-space-1 flex flex-col">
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
  );
  return (
    <nav
      aria-label={label}
      className="cip-contents rounded-medium border-border-subtle bg-surface-raised p-space-4 border"
    >
      <div className={mobileDisclosure ? 'hidden lg:block' : undefined}>
        <p className="type-label text-text-primary mb-space-3">{label}</p>
        {items}
      </div>
      {mobileDisclosure ? (
        <Accordion className="lg:hidden">
          <AccordionItem value="contents">
            <AccordionHeader render={<h2 />}>
              <AccordionTrigger
                className={`type-label text-text-primary flex min-h-11 w-full items-center justify-between ${focusRing}`}
              >
                {label}
                <span aria-hidden="true">⌄</span>
              </AccordionTrigger>
            </AccordionHeader>
            <AccordionPanel>{items}</AccordionPanel>
          </AccordionItem>
        </Accordion>
      ) : null}
    </nav>
  );
}
