import { cx } from './classes';

// Display syntax only. The caller must supply a handle resolved for this identity.
const handleSyntax = /^([a-z0-9_.-]{1,28})(@[a-z0-9_.-]{1,15})?$/;

export function parseDisplayHandle(value?: string | null) {
  const handle = value?.trim().replace(/^\$/, '');
  if (!handle || handle === '.' || handle === '..' || handle.length > 28)
    return null;

  const parts = handleSyntax.exec(handle);
  if (!parts || (!parts[2] && handle.length > 15)) return null;
  return { full: `$${handle}`, name: parts[1], suffix: parts[2] };
}

type ADAHandleChipProps = {
  handle: NonNullable<ReturnType<typeof parseDisplayHandle>>;
  size?: 'inline' | 'label';
};

export function ADAHandleChip({ handle, size = 'inline' }: ADAHandleChipProps) {
  const inlineWidth =
    (handle.suffix?.length ?? 0) > 14 ? 'max-w-[18ch]' : 'max-w-[16ch]';

  return (
    <span
      dir="ltr"
      translate="no"
      title={handle.full}
      className={cx(
        'border-border-subtle bg-surface-sunken text-text-primary inline-flex max-w-full min-w-0 items-center rounded-full border px-1.5 whitespace-nowrap',
        size === 'inline' ? 'type-mono-small h-5' : 'type-mono h-[26px]',
      )}
    >
      <span className="sr-only">ADA Handle {handle.full}</span>
      <span
        aria-hidden="true"
        className={cx(
          'flex min-w-0 overflow-hidden',
          size === 'inline' && cx(inlineWidth, 'lg:max-w-[24ch]'),
        )}
      >
        <span className="text-text-secondary shrink-0">$</span>
        <span className="min-w-0 truncate">{handle.name}</span>
        {handle.suffix && <span className="shrink-0">{handle.suffix}</span>}
      </span>
    </span>
  );
}
