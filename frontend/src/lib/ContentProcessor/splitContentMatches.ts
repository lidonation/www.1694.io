import type { ReactNode } from 'react';

export const splitContentMatches = (
  content: string,
  pattern: RegExp,
  render: (match: RegExpMatchArray) => ReactNode,
): ReactNode[] => {
  const parts: ReactNode[] = [];
  let lastIndex = 0;
  for (const match of content.matchAll(pattern)) {
    if (match.index > lastIndex) {
      parts.push(content.substring(lastIndex, match.index));
    }
    parts.push(render(match));
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < content.length) {
    parts.push(content.substring(lastIndex));
  }
  return parts;
};
