import { marked, type Token, type Tokens } from 'marked';

const replaceOnce = (text: string, raw: string, value: string) =>
  text.replace(raw, () => value);

type Inline = { text: string; tokens: Token[] };

const tableCells = (token: Tokens.Table) =>
  [token.header, ...token.rows].flat() as Inline[];

const children = (token: Token): Token[] => {
  if (token.type === 'list')
    return (token.items as Inline[]).flatMap((item) => item.tokens);
  if (token.type === 'table')
    return tableCells(token as Tokens.Table).flatMap((cell) => cell.tokens);
  return 'tokens' in token && Array.isArray(token.tokens) ? token.tokens : [];
};

const hasInlineHtml = (token: Token): boolean =>
  children(token).some(
    (child) => child.type === 'html' || hasInlineHtml(child),
  );

export function copyNoteText(source: string) {
  let imagesRemoved = 0;
  const htmlToMarkdown = (html: string) => {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const walk = (node: Node): string => {
      if (node.nodeType === Node.TEXT_NODE)
        return (node.textContent ?? '').replace(/([\\`*_{}[\]<>#!|])/g, '\\$1');
      if (!(node instanceof Element)) return '';
      const tag = node.tagName.toLowerCase();
      if (tag === 'img') {
        imagesRemoved++;
        return '';
      }
      if (['script', 'style', 'iframe', 'object', 'template'].includes(tag))
        return '';
      const text = Array.from(node.childNodes, walk).join('');
      if (/^h[1-6]$/.test(tag))
        return `\n\n${'#'.repeat(Number(tag[1]))} ${text}\n\n`;
      if (tag === 'strong' || tag === 'b') return `**${text}**`;
      if (tag === 'em' || tag === 'i') return `*${text}*`;
      if (tag === 'li') {
        const ordered = node.parentElement?.tagName === 'OL';
        const index = node.parentElement
          ? Array.from(node.parentElement.children).indexOf(node) + 1
          : 1;
        return `${ordered ? `${index}.` : '-'} ${text.trim()}\n`;
      }
      if (tag === 'a') {
        try {
          const url = new URL(node.getAttribute('href') ?? '');
          if (['http:', 'https:', 'ipfs:', 'mailto:'].includes(url.protocol))
            return `[${text}](${url.href.replace(/\(/g, '%28').replace(/\)/g, '%29')})`;
        } catch {
          /* Invalid legacy links become plain text. */
        }
        return text;
      }
      if (tag === 'br') return '\n';
      if (tag === 'code') return `\`${text}\``;
      if (['p', 'div', 'ul', 'ol', 'blockquote'].includes(tag))
        return `\n\n${text.trim()}\n\n`;
      return text;
    };
    return Array.from(doc.body.childNodes, walk)
      .join('')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  };
  let marker = 'NOTERATIONALECODE';
  while (source.includes(marker)) marker += 'X';
  const code: string[] = [];
  let text = source;
  marked.walkTokens(marked.lexer(source), (token) => {
    if (token.type === 'code' || token.type === 'codespan') {
      const key = `${marker}${code.length}END`;
      code.push(token.raw);
      text = replaceOnce(text, token.raw, key);
    }
  });
  if (
    /^\s*<(?:!doctype|html|p|div|h[1-6]|ul|ol|strong|em|img|br|blockquote)\b/i.test(
      text,
    )
  ) {
    text = htmlToMarkdown(text);
  }
  const tokens = marked.lexer(text);
  const visit = (token: Token) => {
    if (token.type === 'image') {
      imagesRemoved++;
      text = replaceOnce(text, token.raw, '');
    } else if (token.type === 'html') {
      text = replaceOnce(text, token.raw, htmlToMarkdown(token.raw));
    } else if (token.type === 'table') {
      for (const cell of tableCells(token as Tokens.Table)) {
        if (
          cell.tokens.some(
            (child) => child.type === 'html' || hasInlineHtml(child),
          )
        )
          text = replaceOnce(
            text,
            cell.text,
            htmlToMarkdown(marked.Parser.parseInline(cell.tokens)),
          );
        else cell.tokens.forEach(visit);
      }
    } else if (
      ['paragraph', 'heading', 'text'].includes(token.type) &&
      hasInlineHtml(token)
    ) {
      text = replaceOnce(
        text,
        token.raw.trimEnd(),
        htmlToMarkdown(marked.parser([token])),
      );
    } else children(token).forEach(visit);
  };
  tokens.forEach(visit);
  // Remove complete unused image definitions, including multiline destinations/titles.
  for (const label of Object.keys(tokens.links)) {
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const definition = new RegExp(
      `^ {0,3}\\[${escaped}\\]:[\\t ]*(?:\\n[\\t ]*)?(?:<[^\\n>]*>|[^\\s]+)[\\t ]*(?:\\n[\\t ]+)?(?:(?:"[^"\\n]*"|'[^'\\n]*'|\\([^\\n)]*\\))?[\\t ]*)(?:\\n|$)`,
      'gmi',
    );
    const withoutDefinition = text.replace(definition, '');
    if (!withoutDefinition.toLowerCase().includes(`[${label.toLowerCase()}]`))
      text = withoutDefinition;
  }
  for (const [index, raw] of code.entries())
    text = replaceOnce(text, `${marker}${index}END`, raw);
  return { text: text.trim(), imagesRemoved };
}
