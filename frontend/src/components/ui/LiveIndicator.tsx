import type { ReactNode } from 'react';
import './live-indicator.css';

export function LiveIndicator({
  active = true,
  children,
}: {
  active?: boolean;
  children: ReactNode;
}) {
  return (
    <span data-live={active} className="home-live">
      <span aria-hidden="true" className="home-live-dot" />
      <span className="home-live-number">{children}</span>
    </span>
  );
}
