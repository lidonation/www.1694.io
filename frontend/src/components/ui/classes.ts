export const cx = (...parts: (string | false | null | undefined)[]) =>
  parts.filter(Boolean).join(' ');

export const focusRing =
  'ui-focus:outline-2 ui-focus:outline-offset-2 ui-focus:outline-focus-ring';

// A raised content panel (group page sections, proposal page blocks).
export const raisedPanel =
  'bg-surface-raised border-border-subtle rounded-large border p-space-5 min-w-0';

// Shared by the secondary button, icon button, select button and filter chip.
export const outlinedControl = cx(
  'border border-border-control bg-surface-raised text-text-primary',
  'not-data-pressed:ui-hover:bg-surface-sunken',
  'data-disabled:border-transparent data-disabled:bg-border-subtle data-disabled:text-text-secondary',
  focusRing,
);

// Label tooltips on icon-only triggers (icon buttons, header popup triggers).
export const tooltipContent =
  'type-caption rounded-small border-border-control bg-surface-raised text-text-primary max-w-60 border px-space-2 py-space-1';

// Radius and padding are left to each field so no two utilities compete.
export const inputBase = cx(
  'type-body h-10 w-full min-w-0 border border-border-control bg-surface-raised text-text-primary placeholder:text-text-secondary',
  'aria-invalid:border-status-danger aria-invalid:ring-1 aria-invalid:ring-status-danger aria-invalid:ring-inset',
  'data-disabled:cursor-not-allowed data-disabled:bg-surface-sunken data-disabled:text-text-secondary',
  focusRing,
);
