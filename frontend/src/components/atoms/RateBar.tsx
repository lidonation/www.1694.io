/** The bar under a printed rate. Decoration: the rate and its counts are the content. */
export function RateBar({
  value,
  max,
  className = '',
}: {
  value: number;
  max: number;
  className?: string;
}) {
  return (
    <progress
      className={`bg-border-subtle rounded-pill [&::-moz-progress-bar]:bg-action-primary [&::-webkit-progress-bar]:bg-border-subtle [&::-webkit-progress-value]:bg-action-primary h-2 w-full appearance-none overflow-clip ${className}`}
      value={value}
      max={max}
      aria-hidden="true"
    />
  );
}
