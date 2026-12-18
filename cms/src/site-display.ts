import { APIError, type Field, type GlobalConfig } from 'payload';
import { allow } from './policy';
import { footerHosts, noticeTargets, siteDisplayLocales, validFooterUrl, validateNotice, type FooterKey } from './site-display.contract';

const footerKeys = Object.keys(footerHosts) as FooterKey[];

export const siteDisplay: GlobalConfig = {
  slug: 'site-display',
  label: 'Site display',
  access: { read: allow('publisher'), update: allow('publisher'), readVersions: allow('publisher') },
  versions: { drafts: true, max: 50 },
  fields: [
    { name: 'noticeEnabled', type: 'checkbox', defaultValue: false },
    { name: 'startsAt', type: 'date', admin: { date: { pickerAppearance: 'dayAndTime' } } },
    { name: 'endsAt', type: 'date', admin: { date: { pickerAppearance: 'dayAndTime' } } },
    { name: 'noticeTarget', type: 'select', options: [
      { value: noticeTargets[0], label: 'About DReps' },
      { value: noticeTargets[1], label: 'Learn about CIP-1694' },
    ] },
    { name: 'copy', type: 'group', admin: { description: 'If a translation is missing or incomplete, the entire notice uses English.' }, fields: siteDisplayLocales.map((locale): Field => ({
      name: locale, label: locale.toUpperCase(), type: 'group', fields: [
        { name: 'message', type: 'textarea', maxLength: 280 },
        { name: 'linkLabel', type: 'text', maxLength: 80 },
      ],
    })) },
    { name: 'footerLinks', type: 'group', admin: { description: 'Blank fields keep the site defaults. A blank Support field hides that link.' }, fields: footerKeys.map((key): Field => ({
      name: key, type: 'text', maxLength: 300,
      admin: { description: `HTTPS on ${footerHosts[key].join(' or ')} only. No query or fragment.` },
      validate: (value: string | null | undefined) => !value || validFooterUrl(key, value) || 'Enter an approved HTTPS destination.',
    })) },
  ],
  hooks: {
    beforeChange: [({ data, originalDoc }) => {
      if (data._status !== 'draft') {
        const effective = { ...originalDoc, ...data };
        const error = validateNotice(effective);
        if (error) throw new APIError(error, 400, undefined, true);
        for (const key of footerKeys) {
          const href = effective.footerLinks?.[key];
          if (href && !validFooterUrl(key, href)) throw new APIError(`Invalid ${key} destination.`, 400, undefined, true);
        }
      }
      return data;
    }],
  },
};
