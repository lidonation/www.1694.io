'use client';

import { useRef } from 'react';
import { useServerInsertedHTML } from 'next/navigation';

interface ServerInsertedScriptProps {
  html: string;
  id?: string;
}

/**
 * An inline script that is part of the server HTML only. React never hydrates
 * it, so text or scripts that other software (browser extensions, Cypress) adds
 * to `<head>` cannot cause a hydration mismatch (#763).
 */
export function ServerInsertedScript({ html, id }: ServerInsertedScriptProps) {
  const inserted = useRef(false);
  useServerInsertedHTML(() => {
    if (inserted.current) return null;
    inserted.current = true;
    return <script id={id} dangerouslySetInnerHTML={{ __html: html }} />;
  });
  return null;
}
