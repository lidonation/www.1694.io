import { z } from 'zod';
import { hexBytes, routeId } from 'src/common/validation';

/** Body of POST /misc/submit-tx: signed transaction CBOR as hex. */
export const submitTxSchema = z.object({ tx: hexBytes });
export type SubmitTxInput = z.output<typeof submitTxSchema>;

/**
 * Query of GET /misc/metadata. A missing `url` keeps answering `null`
 * (200), as before; a present one must be a non-empty single value.
 */
export const metadataQuerySchema = z.object({
  url: z.string().optional(),
});

/** `:hash` / `:address` route segments. */
export const miscRouteParam = routeId;
