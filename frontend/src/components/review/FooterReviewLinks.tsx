'use client';

import { useId } from 'react';
import { Link } from '@/navigation';
import { sectionLabels } from '@/lib/reviewCopy';
import { menuCopy } from '@/lib/reviewMenuCopy';
import { reviewPath, reviewSections } from '@/lib/reviewRoutes';

/** The review screens, for the footer of an account on the reviewers' list. English only, as they are. */
export function FooterReviewLinks() {
  const id = useId();
  return (
    <nav className="footer-review" aria-labelledby={id} lang="en">
      <h2 id={id} className="type-label">
        {menuCopy.item}
      </h2>
      <ul>
        {reviewSections.map((section) => (
          <li key={section}>
            <Link
              className="footer-link type-body-small"
              href={reviewPath(section)}
            >
              {sectionLabels[section]}
            </Link>
          </li>
        ))}
      </ul>
      <p className="type-caption">{menuCopy.line}</p>
    </nav>
  );
}
