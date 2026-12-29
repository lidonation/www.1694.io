import { useScreenDimension } from '@/hooks';
import { convertString } from '@/lib';
import Link from 'next/link';
import React from 'react';
import BreadCrumbSeparator from '../atoms/svgs/BreadCrumbSeparator';
import HomeIcon from '../atoms/svgs/HomeIcon';

type BreadCrumbsProps = {
  crumbs?: {
    label: string;
    href?: string;
  }[];
};

function BreadCrumbs({ crumbs }: BreadCrumbsProps) {
  const { isDesktop } = useScreenDimension();

  return (
    <nav
      aria-label="Breadcrumb"
      className="border-border-subtle w-full border-b"
    >
      <div className="base_container">
        <ol className="gap-x-space-1 gap-y-space-1 px-space-1 py-space-2 md:gap-x-space-2 flex min-w-0 flex-wrap items-center">
          <li className="inline-flex items-center">
            {crumbs?.length > 0 ? (
              <Link
                href="/"
                className="text-text-primary hover:text-text-secondary type-label inline-flex items-center"
              >
                <HomeIcon />
                CIP 1694
              </Link>
            ) : (
              <span className="text-text-secondary type-body-small inline-flex items-center">
                <HomeIcon />
                CIP 1694
              </span>
            )}
          </li>
          {crumbs?.length > 0 &&
            crumbs.map((crumb, index) => {
              const isLastCrumb = index === crumbs.length - 1;
              return (
                <li key={index}>
                  <div className="flex items-center">
                    <BreadCrumbSeparator />
                    {isLastCrumb ? (
                      <span className="text-text-secondary ms-space-1 md:ms-space-2 type-body-small">
                        {crumb.label.length > 10
                          ? convertString(crumb.label, !isDesktop)
                          : crumb.label}
                      </span>
                    ) : (
                      <Link
                        href={crumb.href}
                        className="text-text-primary hover:text-text-secondary ms-space-1 md:ms-space-2 type-label"
                      >
                        {crumb.label.length > 10
                          ? convertString(crumb.label, !isDesktop)
                          : crumb.label}
                      </Link>
                    )}
                  </div>
                </li>
              );
            })}
        </ol>
      </div>
    </nav>
  );
}

export default BreadCrumbs;
