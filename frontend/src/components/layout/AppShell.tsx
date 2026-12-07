import { Suspense, type ReactNode } from 'react';
import { Background } from '@/components/atoms/Background';
import { Header } from '@/components/atoms/Header';
import Footer from '@/components/atoms/Footer';
import { ActionPageNavigation } from '@/components/governance/ActionPageNavigation';
import { Container } from './Container';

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
        <main id="content" tabIndex={-1} className="min-w-0 flex-1">
          <Container>
            <ActionPageNavigation>{children}</ActionPageNavigation>
          </Container>
        </main>
        <Footer />
      </div>
    </>
  );
}
