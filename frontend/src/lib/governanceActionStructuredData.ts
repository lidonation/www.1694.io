import type { BreadcrumbItem } from '@/components/ui/navigation.types';
import type { Locale } from '@/constants/locales';
import type { GovernanceActionDetailRecord } from '@/services/requests/governanceActionDetail.contract';
import type { ActionRead } from '@/services/requests/governanceActions.contract';
import { canonicalGovernanceActionId } from './governanceActionId';
import { governanceActionPath } from './governanceActionRoute';
import { shownActionTitle } from './governanceActionTitle';
import { publicOrigin } from './publicMetadata';
import { userMarkdownPlainText } from './userMarkdown';
import { pageGraph, type GraphNode } from './webpageStructuredData';

/** The words of the type and status badges; null for a badge the page leaves out. */
type ActionBadgeLabels = { type: string | null; status: string | null };

/**
 * One `@id` per action, the same in every language and for every form of its
 * ID. Null for an ID that is not a governance action.
 */
export function governanceActionNodeId(id: string): string | null {
  const canonical = canonicalGovernanceActionId(id);
  return (
    canonical && `${publicOrigin()}${governanceActionPath}/${canonical}#action`
  );
}

// Only a document that matches its on-chain hash is the submitter's own words.
function publishedText({ title, anchor }: GovernanceActionDetailRecord) {
  if (anchor.state !== 'match') return { title: null, abstract: null };
  return {
    title: title?.trim() || null,
    abstract: anchor.abstract && userMarkdownPlainText(anchor.abstract),
  };
}

function actionSubject(
  record: GovernanceActionDetailRecord,
  labels: ActionBadgeLabels,
): GraphNode | null {
  const id = governanceActionNodeId(record.id);
  if (!id) return null;
  const { title, abstract } = publishedText(record);
  return {
    '@type': 'CreativeWork',
    '@id': id,
    name: title,
    identifier: record.id,
    abstract,
    datePublished: record.submissionDate,
    additionalType: labels.type,
    // The page warns that a stale status may have changed; markup cannot.
    creativeWorkStatus: record.stale === true ? null : labels.status,
  };
}

/** The action page's schema.org markup, or null when nothing may be published. */
export function governanceActionPageGraph({
  locale,
  indexable,
  result,
  labels,
  trail,
}: {
  locale: Locale;
  indexable: boolean;
  result: ActionRead<GovernanceActionDetailRecord>;
  labels: ActionBadgeLabels;
  /** The items of the visible breadcrumb. */
  trail: readonly BreadcrumbItem[];
}) {
  // Checked before the abstract is parsed, so an unlisted page does no work.
  if (!indexable || result.kind !== 'ok') return null;
  const record = result.data;
  return pageGraph({
    locale,
    path: `${governanceActionPath}/${record.id}`,
    indexable,
    // The title the visitor sees, even beside a warning that it was changed.
    name: shownActionTitle(record)?.trim() || null,
    // Written by whoever submitted the action, in a language we do not know.
    inLanguage: null,
    trail,
    mainEntity: actionSubject(record, labels),
  });
}
