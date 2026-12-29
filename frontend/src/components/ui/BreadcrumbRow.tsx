'use client';

import {
  createContext,
  useContext,
  useState,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

const NoticeTarget = createContext<HTMLDivElement | null>(null);

export function BreadcrumbRow({
  children,
  notices,
  noticeRef,
}: {
  children: ReactNode;
  notices?: ReactNode;
  noticeRef?: (node: HTMLDivElement | null) => void;
}) {
  return (
    <div
      data-breadcrumb-row
      className="gap-x-space-6 gap-y-space-2 flex min-w-0 flex-wrap items-center"
    >
      <div className="min-w-0 flex-1 basis-64">{children}</div>
      <div
        ref={noticeRef}
        data-breadcrumb-notices
        className="gap-x-space-3 gap-y-space-1 ms-auto flex max-w-full min-w-0 flex-wrap items-center justify-end text-end wrap-anywhere empty:hidden [&>*]:min-w-0 [&>*]:justify-end"
      >
        {notices}
      </div>
    </div>
  );
}

// Nested routes own their live data; scope the target to their page frame.
export function BreadcrumbNoticeFrame({
  trail,
  children,
  ...props
}: ComponentPropsWithoutRef<'div'> & { trail: ReactNode }) {
  const [target, setTarget] = useState<HTMLDivElement | null>(null);
  return (
    <NoticeTarget.Provider value={target}>
      <div {...props}>
        <BreadcrumbRow noticeRef={setTarget}>{trail}</BreadcrumbRow>
        {children}
      </div>
    </NoticeTarget.Provider>
  );
}

// Until the frame's row mounts (server HTML, first hydration pass) the notice
// renders where it is declared, so it is never missing from the page.
export function BreadcrumbNotice({ children }: { children: ReactNode }) {
  const target = useContext(NoticeTarget);
  return target ? createPortal(children, target) : children;
}
