/** Changes finished in each of the last 13 weeks, oldest first. */
export function ProjectWeeks({
  weeks,
  label,
}: {
  weeks: readonly number[];
  label: string;
}) {
  const highest = Math.max(1, ...weeks);
  return (
    <div role="img" aria-label={`${label}: ${weeks.join(', ')}`}>
      <div className="gap-space-2 flex h-12 items-end">
        {weeks.map((count, index) => (
          <div
            key={index}
            title={String(count)}
            className="bg-data-1 rounded-t-small min-h-0.5 flex-1"
            style={{ height: `${(count / highest) * 100}%` }}
          />
        ))}
      </div>
      <p className="type-caption mt-space-1">{label}</p>
    </div>
  );
}
