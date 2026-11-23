import DOMPurify from 'isomorphic-dompurify';
import { marked } from 'marked';

export const renderMarkdown = (content: string): string =>
  DOMPurify.sanitize(marked.parse(content, { async: false }) as string, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form', 'style'],
    FORBID_ATTR: ['style'],
    ADD_ATTR: ['target'],
  });
