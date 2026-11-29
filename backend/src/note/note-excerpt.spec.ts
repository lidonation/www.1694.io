import { describe, expect, it } from 'vitest';
import { noteExcerpt } from './note-excerpt';

describe('plain-text note card excerpts', () => {
  it('renders Markdown without formatting or link destinations', () => {
    expect(
      noteExcerpt(
        '# Title\n\n**Bold** and [words](https://secret.example/path)\n\n- item\n\n![image](https://secret.example/file)',
      ),
    ).toBe('Title Bold and words item');
  });
  it('reads legacy HTML/entities without scripts, styles, tags or URLs', () => {
    expect(
      noteExcerpt(
        '<style>body{color:red}</style><script>alert(1)</script><p>Hello &amp; <b>world</b><a href="https://example.com">link</a></p>',
      ),
    ).toBe('Hello & worldlink');
  });
  it('uses a bounded first-lines excerpt and handles empty notes', () => {
    expect(noteExcerpt('a'.repeat(1000))).toHaveLength(320);
    expect(noteExcerpt('')).toBe('');
    expect(noteExcerpt('A\n\nB')).toBe('A B');
  });
  it('never cuts an emoji or other astral character in half at the limit', () => {
    const excerpt = noteExcerpt(`${'a'.repeat(319)}\u{1F680} after`);
    expect(excerpt).toBe('a'.repeat(319));
    expect(noteExcerpt(`${'a'.repeat(318)}\u{1F680} after`)).toBe(
      `${'a'.repeat(318)}\u{1F680}`,
    );
  });
});
