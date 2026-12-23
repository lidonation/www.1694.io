'use client';

import { useEffect, useState, type RefObject } from 'react';
import { useTranslations } from 'next-intl';
import { stickyTabsHeight } from '@/hooks/useStickyTabs';
import { IconButton } from './IconButton';

const GAP = 16;

/** Returns to the top of a long list once it is well above the view. */
export function BackToTop({
  list,
  inset = 0,
}: {
  /** The list; it takes focus, so it needs `tabIndex={-1}`. */
  list: RefObject<HTMLElement | null>;
  /** Height (px) of the page's own bar held above the list. */
  inset?: number;
}) {
  const t = useTranslations('timeline');
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const update = () => {
      const top = list.current?.getBoundingClientRect().top ?? 0;
      setVisible(top < -window.innerHeight / 2);
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [list]);
  if (!visible) return null;
  const back = () => {
    const node = list.current;
    if (!node) return;
    const still =
      document.documentElement.dataset.motion === 'reduce' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({
      top:
        window.scrollY +
        node.getBoundingClientRect().top -
        stickyTabsHeight() -
        inset -
        GAP,
      behavior: still ? 'instant' : 'smooth',
    });
    node.focus({ preventScroll: true });
  };
  return (
    <div
      data-back-to-top
      className="fixed end-4 bottom-4 z-20 rounded-full shadow-lg print:hidden"
    >
      <IconButton
        icon="arrow-up"
        label={t('backToTop')}
        tooltipSide="left"
        onClick={back}
      />
    </div>
  );
}
