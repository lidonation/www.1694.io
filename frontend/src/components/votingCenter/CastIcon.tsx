const paths = {
  yes: 'M4 12l5 5L20 6',
  no: 'M6 6l12 12M6 18L18 6',
  abstain: 'M5 12h14',
  external: 'M6 18L18 6M7 6h11v11',
  pen: 'M4 16L17 3l4 4L8 20l-5 1zM14 6l4 4',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
};

export function CastIcon({
  name,
  width = 18,
}: {
  name: keyof typeof paths;
  width?: number;
}) {
  return (
    <svg
      aria-hidden="true"
      width={width}
      height={18}
      className="shrink-0"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
