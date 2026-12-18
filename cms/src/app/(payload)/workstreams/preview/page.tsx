import config from '@payload-config';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { getPayload } from 'payload';
import { staffRole } from '../../../../policy';
import { carrierNames, parseContent, workstreamsSlug } from '../../../../workstreams/content';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'CIP-1694 Workstreams Preview', robots: { index: false, follow: false } };

export default async function WorkstreamsPreview() {
  const payload = await getPayload({ config });
  const { user } = await payload.auth({ headers: await headers() });
  const role = staffRole(user);
  if (role !== 'editor' && role !== 'publisher') notFound();
  const draft = await payload.findGlobal({ slug: workstreamsSlug, draft: true, depth: 0, overrideAccess: false, user });
  const content = parseContent(draft.content);

  return (
    <main lang="en">
      <h1>CIP-1694 Workstreams Preview</h1>
      <p>Saved CMS content. This preview is private.</p>
      <p>Compiled on <time dateTime={content.compiled}>{content.compiled}</time>.</p>
      {content.sections.map(({ heading, items }) => (
        <section key={heading}>
          <h2>{heading}</h2>
          {items.map((item) => (
            <article key={item.workstream}>
              <h3>{item.workstream}</h3>
              <p>{item.status} · Checked <time dateTime={item.checked}>{item.checked}</time></p>
              <p>{item.detail}</p>
              <p>Carried by: {typeof item.group === 'string' ? carrierNames.get(item.group) : item.group.name}</p>
              {item.attributionNote && <p>{item.attributionNote}</p>}
              <ul>
                {item.source.map(({ label, url }, index) => <li key={`${url}-${index}`}><a href={url} rel="noreferrer">{label}</a></li>)}
              </ul>
            </article>
          ))}
        </section>
      ))}
    </main>
  );
}
