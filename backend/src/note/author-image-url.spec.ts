import { describe, expect, it } from 'vitest';
import { authorImageUrl } from './author-image-url';

describe('authorImageUrl', () => {
  it.each([
    'https://example.com/a.png',
    'http://example.com/a.png',
    'ipfs://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi',
  ])('keeps %s', (url) => expect(authorImageUrl(url)).toBe(url));

  it.each([
    null,
    '',
    'not a url',
    'javascript:alert(1)',
    'data:image/png;base64,AAAA',
    'https://user:secret@example.com/a.png',
    'https://user@example.com/a.png',
  ])('drops %s', (url) => expect(authorImageUrl(url)).toBeNull());
});
