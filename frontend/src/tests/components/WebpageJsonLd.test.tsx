import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { WebpageJsonLd } from '@/components/seo/WebpageJsonLd';
import { websiteData } from '@/lib/webpageStructuredData';

// A script-data terminator is dangerous even when it occurs in a JSON string.
test('embeds a single inert script and preserves the original string', () => {
  const name = '1694.io </ScRiPt> <span> & "字"';
  const data = { ...websiteData(), name };
  const html = renderToStaticMarkup(<WebpageJsonLd data={data} />);
  const document = new DOMParser().parseFromString(html, 'text/html');
  const scripts = document.querySelectorAll('script');
  expect(scripts).toHaveLength(1);
  expect(scripts[0].type).toBe('application/ld+json');
  expect(scripts[0].textContent).not.toContain('<');
  expect(JSON.parse(scripts[0].textContent ?? '')).toEqual(data);
  expect(document.querySelector('span')).toBeNull();
});
