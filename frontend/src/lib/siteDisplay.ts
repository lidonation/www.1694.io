import { z } from 'zod';
import { locales } from '@/constants/locales';

import {
  footerHosts,
  validFooterUrl,
  type FooterKey,
} from '../../../cms/src/site-display.contract';

const footerLinks = z
  .object({})
  .catchall(z.unknown())
  .transform((links) => {
    const approved: Partial<Record<FooterKey, string>> = {};
    for (const key of Object.keys(footerHosts) as FooterKey[]) {
      const value = links[key];
      if (typeof value === 'string' && validFooterUrl(key, value)) {
        approved[key] = value;
      }
    }
    return approved;
  });

export const siteDisplaySchema = z.object({
  notice: z
    .object({
      language: z.enum(locales.variants),
      message: z.string().min(1).max(280),
      link: z
        .object({
          target: z.enum(['help', 'cip1694']),
          label: z.string().min(1).max(80),
        })
        .nullable(),
      endsAt: z.iso.datetime(),
    })
    .nullable(),
  footerLinks,
});

export type SiteDisplay = z.infer<typeof siteDisplaySchema>;
export const emptySiteDisplay: SiteDisplay = { notice: null, footerLinks: {} };
