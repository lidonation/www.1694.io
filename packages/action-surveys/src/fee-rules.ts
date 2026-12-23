import { HttpException } from '@nestjs/common';

/**
 * Sponsored transactions that hold platform inputs: submitted ones, and pool or
 * committee drafts kept while their signature is collected (spec 24 §5.3).
 * Survey batches are stored as pending ones.
 */
export const RESERVING_FEE_INPUTS = `mode = 'sponsored' AND (state IN ('pending', 'submitted', 'confirmed') OR (state = 'draft' AND offline_signer IS NOT NULL))`;

export function feeError(
  code: string,
  status = 400,
  details?: Record<string, number | boolean>,
): never {
  throw new HttpException({ ...details, code, message: code }, status);
}
