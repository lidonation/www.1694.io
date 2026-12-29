'use client';

import type { ReactNode } from 'react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/react/tooltip';
import { cx, focusRing, tooltipContent } from '@/components/ui/classes';

export function ExactValue({
  exact,
  children,
}: {
  exact: string;
  children: ReactNode;
}) {
  return (
    <Tooltip type="description">
      <TooltipTrigger
        render={<span role="img" />}
        tabIndex={0}
        className={cx('rounded-small', focusRing)}
        aria-label={exact}
        title={exact}
      >
        <span aria-hidden="true">{children}</span>
      </TooltipTrigger>
      <TooltipContent render={<span />} className={tooltipContent}>
        {exact}
      </TooltipContent>
    </Tooltip>
  );
}
