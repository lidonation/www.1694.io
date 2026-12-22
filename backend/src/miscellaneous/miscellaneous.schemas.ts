import { z } from 'zod';
import { hexBytes, routeId } from 'src/common/validation';

/** Body of POST /misc/submit-tx: signed transaction CBOR as hex. */
export const submitTxSchema = z.object({ tx: hexBytes });
export type SubmitTxInput = z.output<typeof submitTxSchema>;

/** `:hash` / `:address` route segments. */
export const miscRouteParam = routeId;
