'use client';

import {
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type ReactNode,
} from 'react';
import { useTranslations } from 'next-intl';
import { liquidScrollTo } from '@/lib/liquidScroll';
import { pixels } from '@/lib/motion';
import { Button } from './Button';
import { cx } from './classes';

/** Rem past the cap that are shown anyway: the button would take as much. */
const SLACK = 6;

const rootStyle = () => getComputedStyle(document.documentElement);

/**
 * Content cut at a set height, with a faded edge and a button that opens the
 * rest (#957). All of it stays in the page for search engines, screen readers
 * and find in page. The height eases as the site's liquid growth.
 */
export function CappedContent({
  height,
  open,
  onOpenChange,
  moreLabel,
  children,
}: {
  /** The collapsed height, in rem. */
  height: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  moreLabel: string;
  children: ReactNode;
}) {
  const t = useTranslations('governanceReference');
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const fade = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLSpanElement>(null);
  const afterToggle = useRef<(() => void) | null>(null);
  // Null until measured: the server caps the text, but cannot tell if it fits.
  const [overflows, setOverflows] = useState<boolean | null>(null);
  const capped = !open && overflows !== false;

  useEffect(() => {
    const element = content.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      const rem = pixels(rootStyle().fontSize) || 16;
      setOverflows(element.offsetHeight > (height + SLACK) * rem);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [height]);

  useLayoutEffect(() => {
    afterToggle.current?.();
    afterToggle.current = null;
  }, [open]);

  const reveal = (target: HTMLElement) => {
    afterToggle.current = () => liquidScrollTo(target, { block: 'center' });
    onOpenChange(true);
  };
  const onFocus = ({ target }: FocusEvent<HTMLElement>) => {
    if (!fade.current || !target.matches(':focus-visible')) return;
    const edge = fade.current.getBoundingClientRect().top;
    if (target.getBoundingClientRect().bottom > edge) reveal(target);
  };
  // Only the browser scrolls the cut box: for find in page, a link or a focus.
  const revealScrolled = () => {
    const box = mark.current?.parentElement;
    if (!capped || !box?.scrollTop || !mark.current) return;
    mark.current.style.top = `${box.scrollTop + box.clientHeight / 2}px`;
    reveal(mark.current);
  };
  // A link to a text in the page scrolls the box before React listens to it.
  const onMount = useEffectEvent(revealScrolled);
  useEffect(() => onMount(), []);
  const close = (button: HTMLElement) => {
    afterToggle.current = () => {
      const box = root.current;
      const edge = pixels(rootStyle().scrollPaddingTop);
      if (!box || box.getBoundingClientRect().top >= edge) return;
      // Start from the button, not from the page that moved up in its place.
      button.scrollIntoView({ block: 'center', behavior: 'instant' });
      liquidScrollTo(box);
    };
    onOpenChange(false);
  };

  return (
    <div ref={root} className="gap-space-3 flex min-w-0 flex-col items-start">
      {/* Wider than its content by the padding below, so focus rings fit. */}
      <div data-grow className="-mx-space-1 -mt-space-1 min-w-0 self-stretch">
        <div
          id={id}
          data-capped={capped ? '' : undefined}
          onFocus={onFocus}
          onScroll={revealScrolled}
          style={capped ? { maxHeight: `${height}rem` } : undefined}
          className={cx(
            'px-space-1 pt-space-1 relative',
            capped &&
              'overflow-hidden print:max-h-none! print:overflow-visible noscript:max-h-none!',
          )}
        >
          <div ref={content} className="flow-root">
            {children}
          </div>
          <span ref={mark} className="absolute" />
          {capped && overflows && (
            <div
              ref={fade}
              data-capped-fade
              className="from-surface-raised pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-linear-to-t to-transparent print:hidden"
            />
          )}
        </div>
      </div>
      {overflows && (
        <div className="print:hidden">
          <Button
            variant="secondary"
            aria-expanded={open}
            aria-controls={id}
            onClick={({ currentTarget }) =>
              open ? close(currentTarget) : onOpenChange(true)
            }
          >
            {open ? t('showLess') : moreLabel}
          </Button>
        </div>
      )}
    </div>
  );
}
