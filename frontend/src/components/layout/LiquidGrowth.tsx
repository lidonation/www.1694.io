'use client';

import { useEffect } from 'react';
import { startLiquidGrowth } from '@/lib/liquidGrowth';

/** Mounted once in the shell; any `[data-grow]` region on any page eases. */
export function LiquidGrowth() {
  useEffect(() => startLiquidGrowth(), []);
  return null;
}
