import { sourceLanguage } from './sourceLanguage';
import type { SingleDRep } from '../../types/api';
import { profileDisplayName, isVotingOptionView } from '@/lib/drepDisplay';

function nameText(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (value && typeof value === 'object' && '@value' in value)
    return nameText(value['@value']);
  return '';
}

export function authoredProfileName(drep: SingleDRep): string {
  const body = drep.metadata?.json_metadata?.body;
  return (
    nameText(body?.givenName) ||
    nameText(body?.dRepName) ||
    nameText(drep.drep_name)
  );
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

export function profileNameLanguage(drep: SingleDRep): string {
  const body = drep.metadata?.json_metadata?.body;
  const source = [body?.givenName, body?.dRepName, drep.drep_name].find(
    (value) => nameText(value),
  );
  return sourceLanguage(source);
}
