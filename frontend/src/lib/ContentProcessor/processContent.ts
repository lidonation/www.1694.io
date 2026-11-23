import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { governanceActionProcessor } from './governanceActionProcessor';
import { imageProcessor } from './imageProcessor';
import { pdfProcessor } from './pdfProcessor';
import { youtubeVimeoProcessor } from './youtubeVimeoProcessor';

export const processContent = (content: string): ReactNode[] => {
  // Keep static media in the Markdown source so lists and code spans are parsed
  // together. React escapes media values; renderMarkdown sanitises the result.
  let markdown = content ?? '';
  for (const processor of [pdfProcessor, imageProcessor]) {
    markdown = processor(markdown)
      .map((part) =>
        typeof part === 'string' ? part : renderToStaticMarkup(part),
      )
      .join('');
  }

  return youtubeVimeoProcessor(governanceActionProcessor(markdown));
};
