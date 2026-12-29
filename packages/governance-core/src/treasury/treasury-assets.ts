/** The way the treasury tables name ada. */
export const LOVELACE = "lovelace";

const known: Record<string, string> = {
  [LOVELACE]: "ADA",
  c48cbb3d5e57ed56e276bc45f99ab39abe94e6cd7ac39fb402da47ad0014df105553444d:
    "USDM",
  "1f3aec8bfe7ea4fe14c5f121e2a92e301afe414147860d557cac7e345553444378": "USDCx",
};
export const KNOWN_ASSETS = Object.keys(known);
/** An asset we do not know keeps its own ID and its smallest unit, so its amount is never misread. */
export const assetOf = (unit: string) => ({
  unit,
  ticker: known[unit] ?? unit,
  decimals: known[unit] ? 6 : 0,
});

export function decimalAmount(amount: bigint, decimals: number): string {
  if (!decimals) return amount.toString();
  const digits = amount.toString().padStart(decimals + 1, "0");
  const fraction = digits.slice(-decimals).replace(/0+$/, "");
  return digits.slice(0, -decimals) + (fraction && `.${fraction}`);
}
