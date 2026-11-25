import type { ComponentProps } from 'react';

export function Container({ className = '', ...props }: ComponentProps<'div'>) {
  return <div className={`shell-container ${className}`} {...props} />;
}
