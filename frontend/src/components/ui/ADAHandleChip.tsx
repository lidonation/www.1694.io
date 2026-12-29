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

/** Official ADA Handle `$` mark (handle.me brand asset). */
function ADAHandleMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="178 125 180 251"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      focusable="false"
    >
      <path
        d="M240.04 146.432C240.04 142.016 243.688 137.888 250.984 134.048C258.28 130.016 267.88 128 279.784 128C289 128 294.952 129.92 297.64 133.76C299.56 136.448 300.52 138.944 300.52 141.248V149.888C322.216 152.192 337.288 156.224 345.736 161.984C349.192 164.288 350.92 166.496 350.92 168.608C350.92 178.592 348.52 189.344 343.72 200.864C339.112 212.384 334.6 218.144 330.184 218.144C329.416 218.144 326.92 217.28 322.696 215.552C310.024 209.984 299.464 207.2 291.016 207.2C282.76 207.2 277.096 207.968 274.024 209.504C271.144 211.04 269.704 213.44 269.704 216.704C269.704 219.776 271.816 222.176 276.04 223.904C280.264 225.632 285.448 227.168 291.592 228.512C297.928 229.664 304.744 231.68 312.04 234.56C319.528 237.44 326.44 240.896 332.776 244.928C339.112 248.96 344.392 255.008 348.616 263.072C352.84 270.944 354.952 279.008 354.952 287.264C354.952 295.52 354.184 302.336 352.648 307.712C351.112 313.088 348.424 318.656 344.584 324.416C340.936 330.176 335.272 335.36 327.592 339.968C320.104 344.384 311.08 347.648 300.52 349.76V354.368C300.52 358.784 296.872 362.912 289.576 366.752C282.28 370.784 272.68 372.8 260.776 372.8C251.56 372.8 245.608 370.88 242.92 367.04C241 364.352 240.04 361.856 240.04 359.552V350.912C227.56 349.76 216.712 347.936 207.496 345.44C189.832 340.64 181 335.456 181 329.888C181 319.136 182.536 308 185.608 296.48C188.68 284.768 192.328 278.912 196.552 278.912C197.32 278.912 205.288 281.504 220.456 286.688C235.624 291.872 247.048 294.464 254.728 294.464C262.408 294.464 267.4 293.696 269.704 292.16C272.008 290.432 273.16 288.032 273.16 284.96C273.16 281.888 271.048 279.296 266.824 277.184C262.6 274.88 257.32 273.056 250.984 271.712C244.648 270.368 237.736 268.256 230.248 265.376C222.952 262.496 216.136 259.136 209.8 255.296C203.464 251.456 198.184 245.792 193.96 238.304C189.736 230.816 187.624 222.08 187.624 212.096C187.624 176.768 205.096 156.128 240.04 150.176V146.432Z"
        fill="#0CD15B"
      />
    </svg>
  );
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
        'border-border-subtle bg-surface-sunken text-text-primary px-space-2 rounded-pill inline-flex max-w-full min-w-0 items-center border whitespace-nowrap',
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
        <ADAHandleMark
          className={cx(
            'shrink-0 self-center',
            size === 'inline' ? 'h-3.5 w-auto' : 'h-4 w-auto',
          )}
        />
        <span className="min-w-0 truncate">{handle.name}</span>
        {handle.suffix && <span className="shrink-0">{handle.suffix}</span>}
      </span>
    </span>
  );
}
