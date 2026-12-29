import { Suspense, type ReactNode } from 'react';
import { AppNotices } from './AppNotices';
import { SiteNotice } from './SiteDisplay';
import { ShellFooter, ShellHeader } from './shellParts';
import { ReportProvider } from '@/components/reports/ReportProvider';
import { ActionPageNavigation } from '@/components/governance/ActionPageNavigation';
import { SavedCopyNotice } from '@/components/offline/SavedCopyNotice';
import { Container } from './Container';
import { RouteCloud } from './RouteCloud';
import { RecentVisitTracker } from '@/components/search/RecentVisitTracker';
import { LiquidGrowth } from './LiquidGrowth';
import { LiquidScroll } from './LiquidScroll';
import { TransactionTracker } from '@/components/transactions/TransactionTracker';

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <>
      <a className="shell-skip-link" href="#content">
        Skip to content
      </a>
      <div className="flex min-h-screen flex-col">
        <Suspense
          fallback={
            <div
              className="border-border-subtle bg-surface-raised border-b"
              aria-hidden="true"
              data-shell-header-loading
            >
              <div className="header-bar" />
            </div>
          }
        >
          <ShellHeader />
        </Suspense>
        <SiteNotice />
        <SavedCopyNotice />
        <ReportProvider>
          <main
            id="content"
            tabIndex={-1}
            className="relative isolate min-w-0 flex-1"
          >
            <Suspense fallback={null}>
              <RouteCloud />
            </Suspense>
            <Suspense fallback={null}>
              <RecentVisitTracker />
            </Suspense>
            {/* Page growth after first paint eases instead of jumping. */}
            <div data-grow>
              <Container>
                <ActionPageNavigation>{children}</ActionPageNavigation>
              </Container>
            </div>
            <LiquidGrowth />
            <LiquidScroll />
          </main>
          <Suspense fallback={null}>
            <ShellFooter />
          </Suspense>
        </ReportProvider>
        {/* Sticky, not fixed: at the end of the page it rests below the footer. */}
        <div className="shell-dock pointer-events-none sticky z-20 print:hidden">
          <AppNotices />
          <Suspense fallback={null}>
            <TransactionTracker />
          </Suspense>
        </div>
      </div>
    </>
  );
}
