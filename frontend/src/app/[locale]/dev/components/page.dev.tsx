import type { Metadata } from 'next';
import { ComponentGallery } from './ComponentGallery';

// Only built outside production: next.config.js adds the dev.tsx extension then.
export const metadata: Metadata = {
  title: 'Components',
  robots: { index: false, follow: false },
};

export default function ComponentsPage() {
  return <ComponentGallery />;
}
