'use client';

import { useEffect } from 'react';

export default function GlobalError({ error }) {
  useEffect(() => {
    //@todo
    // Capture and report the error as soon as the component mounts or the error changes.
  }, [error]);

  return (
    <html>
      <body className="flex h-screen flex-col items-center justify-center text-center">
        <h2 className="type-title-lg">Something went wrong!</h2>
        <button
          onClick={() => window.location.reload()}
          className="mt-space-4 rounded-small bg-action-primary px-space-4 py-space-2 text-action-on-primary"
        >
          Try again
        </button>
      </body>
    </html>
  );
}
