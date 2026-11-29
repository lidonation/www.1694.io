import { sourceLanguage } from './sourceLanguage';
import type { SingleDRep } from '../../types/api';
import { profileDisplayName, isVotingOptionView } from '@/lib/drepDisplay';

function nameText(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (value && typeof value === 'object' && '@value' in value)
    return nameText(value['@value']);
  return '';
}

// The first nonempty authored name, in display precedence.
function authoredNameSource(drep: SingleDRep): unknown {
  const body = drep.metadata?.json_metadata?.body;
  return [body?.givenName, body?.dRepName, drep.drep_name].find((value) =>
    nameText(value),
  );
}

export function authoredProfileName(drep: SingleDRep): string {
  return nameText(authoredNameSource(drep));
}

export function publicProfileName(
  drep: SingleDRep,
  noName: string,
  automaticNames?: { abstain: string; noConfidence: string },
): string {
  if (automaticNames && isVotingOptionView(drep.view)) {
    return drep.view === 'drep_always_abstain'
      ? automaticNames.abstain
      : automaticNames.noConfidence;
  }
  return (
    authoredProfileName(drep) ||
    (isVotingOptionView(drep.view)
      ? profileDisplayName(drep, drep.view || '')
      : noName)
  );
}

/**
 * Source language of the name `publicProfileName` displays, or undefined when
 * that name is interface text (an automatic option or the no-name fallback).
 */
export function profileNameLanguage(drep: SingleDRep): string | undefined {
  if (isVotingOptionView(drep.view)) return undefined;
  const source = authoredNameSource(drep);
  return source === undefined ? undefined : sourceLanguage(source);
}
