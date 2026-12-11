import { headerDestinations } from '@/components/layout/header.types';
import type { ConstitutionHistory } from '@/lib/constitutionHistory';
import { constitutionChecklistV1 } from './constitutionChecklist.v1';
import type {
  ChecklistActionType,
  ChecklistCitation,
  ChecklistDraft,
  ChecklistItem,
} from './constitutionChecklist.types';

export function checklistVersion(version = constitutionChecklistV1.version) {
  return version === constitutionChecklistV1.version
    ? constitutionChecklistV1
    : null;
}

export function checklistItems(
  data: typeof constitutionChecklistV1,
  type: ChecklistActionType,
): ChecklistItem[] {
  return [...data.common, ...data.byType[type]];
}

export function citationFragment(citation: ChecklistCitation) {
  if ('article' in citation)
    return `article-${citation.article.toLowerCase()}-section-${citation.section}`;
  return `appendix-${citation.appendix.toLowerCase()}-${citation.section.replaceAll('.', '-')}`;
}

export function checklistHref(
  data: typeof constitutionChecklistV1,
  locale: string,
  network: ConstitutionHistory['network'],
  history?: ConstitutionHistory,
  citation?: ChecklistCitation,
) {
  const localId = history?.versions.find(
    ({ anchor }) => anchor?.hash.toLowerCase() === data.anchorHash,
  )?.id;
  const external = network === 'preview' && !localId;
  const prefix = external
    ? `https://www.1694.io/${encodeURIComponent(locale)}`
    : '';
  return {
    external,
    href: `${prefix}${headerDestinations.constitution}?version=${encodeURIComponent(localId ?? data.mainnetVersionId)}${citation ? `#${citationFragment(citation)}` : ''}`,
  };
}

export function markedChecklistItems(draft: ChecklistDraft | undefined) {
  const data = checklistVersion(draft?.version);
  return draft && data
    ? checklistItems(data, draft.actionType).flatMap((item) => {
        const answer = draft.answers[item.id];
        return answer?.mark
          ? [{ item, mark: answer.mark, comment: answer.comment }]
          : [];
      })
    : [];
}
