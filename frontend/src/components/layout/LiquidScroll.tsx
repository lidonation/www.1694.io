'use client';

import { useEffect } from 'react';
import { startLiquidScroll } from '@/lib/liquidScroll';

/** Mounted once in the shell; every link to a place on its own page eases there. */
export function LiquidScroll() {
  useEffect(() => startLiquidScroll(), []);
  return null;
}
