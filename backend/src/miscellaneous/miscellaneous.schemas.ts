import { z } from 'zod';
import { hexBytes, routeId } from 'src/common/validation';

/** Body of POST /misc/submit-tx: signed transaction CBOR as hex. */
export const submitTxSchema = z.object({ tx: hexBytes });
export type SubmitTxInput = z.output<typeof submitTxSchema>;

/** `:hash` / `:address` route segments. */
export const miscRouteParam = routeId;

const hash64 = z.string().regex(/^[0-9a-f]{64}$/);
export const txHashParam = hash64;

/** The parts of a gateway transaction and tip the public status read uses. */
export const chainTransaction = z.object({
  hash: hash64,
  block: hash64,
  block_height: z.number().int().nonnegative(),
  block_time: z.number().int().nonnegative().max(8_640_000_000_000),
});
export const chainTipHeight = z.object({
  height: z.number().int().nonnegative(),
});
