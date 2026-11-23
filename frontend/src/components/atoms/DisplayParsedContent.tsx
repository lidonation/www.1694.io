import React from 'react';
import { renderMarkdown } from '@/lib/renderMarkdown';

const DisplayParsedContent = ({ content }) => {
  return (
    <div className="parsed-content">
      {content.map((item, index) => {
        if (typeof item === 'string') {
          return (
            <p
              className="parsed-content w-full break-words"
              key={index}
              dangerouslySetInnerHTML={{ __html: renderMarkdown(item) }}
            ></p>
          );
        } else if (React.isValidElement(item)) {
          return React.cloneElement(item, { key: index });
        }
        return '';
      })}
    </div>
  );
};

export default DisplayParsedContent;
