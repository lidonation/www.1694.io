const TITLE_LIMIT = 120;
const BODY_LIMIT = 240;

const short = (text: string, limit: number) => {
  const characters = [...text];
  return characters.length > limit
    ? `${characters
        .slice(0, limit - 1)
        .join('')
        .trimEnd()}…`
    : text;
};

/**
 * What the service worker shows, `frontend/public/push-worker.js`. The limits keep the
 * encrypted message under the 4,096 bytes every push service accepts.
 */
export const pushPayload = ({
  title,
  body,
  url,
}: {
  title: string;
  body: string;
  /** A path on this site. */
  url?: string;
}) =>
  JSON.stringify({
    title: short(title, TITLE_LIMIT),
    body: short(body, BODY_LIMIT),
    url,
  });
