import {
  DREP,
  type SurveyVoterRole,
  STAKEHOLDER,
  type SurveyAssignment,
} from './action-surveys.contract';

type Mapping = Pick<SurveyAssignment, 'question' | 'options'>;
export type Candidate = Omit<SurveyAssignment, 'source'> & { roles: number[] };
export type Assignments = {
  drep: SurveyAssignment | null;
  stakeholder: SurveyAssignment | null;
};
export function mapChoices(question: number, labels: unknown): Mapping | null {
  if (
    !Array.isArray(labels) ||
    labels.length !== 3 ||
    !labels.every((label): label is string => typeof label === 'string')
  )
    return null;
  const canonical = labels.map((label) => label.trim().toLowerCase());
  const options = {
    yes: canonical.indexOf('yes'),
    no: canonical.indexOf('no'),
    abstain: canonical.indexOf('abstain'),
  };
  return Object.values(options).includes(-1) ? null : { question, options };
}

export function choose(
  linked: Candidate | null,
  pinned: Candidate | null,
  platform: Candidate | null,
): Assignments {
  const assignment = (
    candidate: Candidate,
    source: SurveyAssignment['source'],
  ): SurveyAssignment => ({
    txHash: candidate.txHash,
    index: candidate.index,
    question: candidate.question,
    options: candidate.options,
    source,
  });
  if (linked?.roles.includes(STAKEHOLDER)) {
    const survey = assignment(linked, 'linked');
    return {
      stakeholder: survey,
      drep: linked.roles.includes(DREP) ? survey : null,
    };
  }
  if (linked?.roles.includes(DREP))
    return {
      drep: assignment(linked, 'linked'),
      stakeholder: platform ? assignment(platform, 'platform') : null,
    };
  const selected = pinned ?? platform;
  const survey = selected
    ? assignment(selected, pinned ? 'pinned' : 'platform')
    : null;
  return {
    stakeholder: survey,
    drep: selected?.roles.includes(DREP) ? survey : null,
  };
}

/** A compatible linked survey takes precedence; a role it excludes uses ours. */
export function chooseRole(
  role: SurveyVoterRole,
  linked: Candidate | null,
  pinned: Candidate | null,
  platform: Candidate | null,
): SurveyAssignment | null {
  const choices: [Candidate | null, SurveyAssignment['source']][] = [
    [linked, 'linked'],
    [linked ? null : pinned, 'pinned'],
    [platform, 'platform'],
  ];
  for (const [candidate, source] of choices) {
    if (!candidate?.roles.includes(role)) continue;
    const { txHash, index, question, options } = candidate;
    return { txHash, index, question, options, source };
  }
  return null;
}
