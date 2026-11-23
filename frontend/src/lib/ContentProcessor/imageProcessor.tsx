import React from 'react';
import { splitContentMatches } from './splitContentMatches';

export const imageProcessor = (content: string) => {
  const imageRegex =
    /\!\[([^\]]+)\]\((?:<a[^>]*href=")?(https?:\/\/[^\s)]+(\.[a-zA-Z]{3,4}))(?:\"[^>]*>.*?<\/a>)?\)/g;

  return splitContentMatches(content, imageRegex, ([, text, url]) => (
    <div className="pb-1/2 relative my-4 xl:w-3/4">
      <img
        src={url}
        alt={text}
        className="absolute h-full w-full rounded-lg object-cover"
      />
    </div>
  ));
};
