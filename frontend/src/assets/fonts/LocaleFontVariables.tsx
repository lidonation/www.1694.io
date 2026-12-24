type FontVariable = [name: string, family: string];

/** The type stacks resolve these on `:root`, so they are set there. */
export function LocaleFontVariables({
  serif,
  sans,
}: {
  serif: FontVariable;
  sans: FontVariable;
}) {
  const [serifName, serifFamily] = serif;
  const [sansName, sansFamily] = sans;
  return (
    <style href={`fonts${serifName}`} precedence="fonts">
      {`:root{${serifName}:${serifFamily};${sansName}:${sansFamily}}`}
    </style>
  );
}
