'use client';

import { Button as UiButton } from '@ui-sdk/react/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/react/tooltip';
import { cx, outlinedControl } from './classes';
import type { IconButtonProps } from './controls.types';
import { Icon } from './Icon';

export type { IconButtonProps } from './controls.types';

export function IconButton({
  icon,
  label,
  tooltipSide = 'top',
  disabled,
  ...props
}: IconButtonProps) {
  return (
    <Tooltip type="label">
      <TooltipTrigger
        render={
          <UiButton {...props} disabled={disabled} focusableWhenDisabled />
        }
        className={cx(
          'rounded-pill inline-flex size-10 shrink-0 cursor-pointer items-center justify-center data-disabled:cursor-not-allowed',
          outlinedControl,
        )}
      >
        <Icon name={icon} size={20} />
      </TooltipTrigger>
      <TooltipContent
        side={tooltipSide}
        sideOffset={8}
        className="type-caption rounded-small border-border-control bg-surface-raised text-text-primary max-w-60 border px-2 py-1"
      >
        {label}
      </TooltipContent>
    </Tooltip>
  );
}
