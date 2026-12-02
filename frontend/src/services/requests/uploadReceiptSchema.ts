import { z } from 'zod';
import { UPLOAD_MIMES } from '../../../../backend/src/attachment/upload-contract';

/** One parse contract for API upload receipts on notes and responses. */
export const uploadReceiptSchema = z.object({
  id: z.int().positive(),
  publicId: z.string().uuid(),
  name: z.string(),
  url: z.string(),
  mediaType: z.enum(UPLOAD_MIMES),
  sizeBytes: z.int().nonnegative(),
  caption: z.string().optional(),
  legacyUrl: z.string().optional(),
});
