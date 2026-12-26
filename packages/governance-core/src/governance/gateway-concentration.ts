import { z } from 'zod';

/** A gateway percentage, 0 to 100. */
export const gatewayShare = z.number().min(0).max(100);

/**
 * The gateway's `Concentration` component: the share of active DRep stake
 * held by the 10, 25, 50 and 100 largest active DReps.
 */
export const gatewayConcentration = z.object({
  top10: gatewayShare,
  top25: gatewayShare,
  top50: gatewayShare,
  top100: gatewayShare,
});
