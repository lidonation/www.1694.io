import { headerDestinations } from '@/components/layout/header.types';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { BreadcrumbRow } from '@/components/ui/BreadcrumbRow';

/** Home › Surveys, then the page title, as the action list frames its page. */
export function SurveyListFrame({
  home,
  title,
}: {
  home: string;
  title: string;
}) {
  return (
    <div className="pt-space-6 pb-space-3" data-survey-frame="list">
      <BreadcrumbRow>
        <Breadcrumbs
          items={[
            { label: home, href: headerDestinations.home },
            { label: title },
          ]}
        />
      </BreadcrumbRow>
      <h1 className="type-title-xl text-text-primary mt-space-8 break-words">
        {title}
      </h1>
    </div>
  );
}
