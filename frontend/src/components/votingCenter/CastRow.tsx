'use client';

import type { ReactNode } from 'react';
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from '@ui-sdk/react/collapsible';

/** Which rows of the card the reader opened or closed. A row they never touched is absent. */
export type CastRows = { asks?: boolean; who?: boolean };

export function CastRow({
  title,
  summary,
  open,
  onOpen,
  children,
}: {
  title: string;
  /** What a closed row still says. */
  summary?: ReactNode;
  open: boolean;
  onOpen: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <Collapsible open={open} onOpenChange={onOpen} className="cast-row">
      <CollapsibleTrigger className="cast-row-trigger">
        <span className="cast-row-title">{title}</span>
        {!open && summary && (
          <>
            {' '}
            <span className="cast-row-summary">{summary}</span>
          </>
        )}
      </CollapsibleTrigger>
      <CollapsiblePanel>{children}</CollapsiblePanel>
    </Collapsible>
  );
}
