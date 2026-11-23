import React from 'react';
import { splitContentMatches } from './splitContentMatches';

export const pdfProcessor = (content: string) => {
  const pdfRegex =
    /\[([^\]]+)\]\(\s*(?:<a[^>]*href=")?(https?:\/\/[^\s)]+\.pdf)(?:"[^>]*>.*?<\/a>)?\s*\)/g;

  return splitContentMatches(content, pdfRegex, ([, text, pdfLink]) => {
    const filenameMatch = pdfLink.match(/\/([^/]+\.pdf)$/);
    const filename = filenameMatch ? filenameMatch[1] : 'Unknown File';

    return (
      <div className="bg-bar_back my-2 inline-flex w-auto rounded px-4 py-1">
        <a
          href={pdfLink}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-2"
        >
          <img
            src="/svgs/notesvgs/pdf.svg"
            alt={`${text} pdf`}
            className="h-12 w-9"
          />
          <p className="text-titles leading-5 font-medium">{filename}</p>
        </a>
      </div>
    );
  });
};
