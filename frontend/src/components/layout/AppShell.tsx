import { Suspense, type ReactNode } from 'react';
import { Background } from '@/components/atoms/Background';
import { Header } from '@/components/atoms/Header';
import { SiteNotice } from './SiteDisplay';
import { FooterWithFeedback } from './FooterWithFeedback';
import { ReportProvider } from '@/components/reports/ReportProvider';
import { ActionPageNavigation } from '@/components/governance/ActionPageNavigation';
import { Container } from './Container';
import { RouteCloud } from './RouteCloud';
import { RecentVisitTracker } from '@/components/search/RecentVisitTracker';
import { LiquidGrowth } from './LiquidGrowth';
import { TransactionTracker } from '@/components/transactions/TransactionTracker';

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <>
      <a className="shell-skip-link" href="#content">
        Skip to content
      </a>
      <Background />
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
          <Header />
        </Suspense>
        <SiteNotice />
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
          </main>
          <FooterWithFeedback />
        </ReportProvider>
        <Suspense fallback={null}>
          <TransactionTracker />
        </Suspense>
      </div>
    </>
  );
}
