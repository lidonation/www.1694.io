import { compile } from 'html-to-text';
import { marked } from 'marked';

const EXCERPT_LENGTH = 320;

const toText = compile({
  wordwrap: false,
  selectors: [
    { selector: 'a', options: { ignoreHref: true } },
    { selector: 'img', format: 'skip' },
    { selector: 'h1', options: { uppercase: false } },
    { selector: 'h2', options: { uppercase: false } },
    { selector: 'h3', options: { uppercase: false } },
    { selector: 'h4', options: { uppercase: false } },
    { selector: 'h5', options: { uppercase: false } },
    { selector: 'h6', options: { uppercase: false } },
    { selector: 'ul', options: { itemPrefix: ' ' } },
    { selector: 'ol', options: { itemPrefix: ' ' } },
  ],
});

/** Supports both the legacy HTML editor and Markdown; return text, never HTML. */
export function noteExcerpt(content: string): string {
  const text = toText(marked.parse(content, { async: false }))
    .replace(/\s+/g, ' ')
    .trim();
  const end = /[\uD800-\uDBFF]/.test(text.charAt(EXCERPT_LENGTH - 1))
    ? EXCERPT_LENGTH - 1
    : EXCERPT_LENGTH;
  return text.slice(0, end);
}
