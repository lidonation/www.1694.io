import { readFileSync } from 'node:fs';
import { compareFixture } from './constitution-comparison-fixture.mjs';

const text = {
  title: null,
  parts: [
    {
      slug: 'article-i',
      title: 'ARTICLE I. CARDANO BLOCKCHAIN TENETS',
      label: 'Article I',
      sections: [
        {
          slug: 'article-i-section-1',
          title: 'Section 1',
          blocks: Array.from({ length: 30 }, () => ({
            type: 'paragraph',
            text: `Original constitution text ${'unbroken'.repeat(24)}.`,
          })),
        },
      ],
    },
  ],
};

/** Answers the constitution API for one network; undefined for any other path. */
export function createConstitutionFixture(network) {
  const history = JSON.parse(
    readFileSync(
      new URL(
        `../cypress/fixtures/constitution/${network}-matched.json`,
        import.meta.url,
      ),
      'utf8',
    ),
  );
  return ({ pathname, searchParams }) => {
    if (pathname === '/constitution') return history;
    if (pathname === '/constitution/compare')
      return compareFixture(history.versions, searchParams);
    const version = history.versions.find(
      ({ id }) => pathname === `/constitution/versions/${id}`,
    );
    return (
      version && {
        ...version,
        text,
        textSource: 'ipfs.2lovelaces.com',
        textCheck: 'match',
      }
    );
  };
}
