import type { DRepParticipation } from '../../types/profile-api';

type AvailableParticipation = DRepParticipation & {
  participation: number;
  total_actions: number;
  non_participation: number;
  rate: number;
};

export function availableParticipation(
  data?: DRepParticipation,
): data is AvailableParticipation {
  return (
    !!data &&
    data.reason === null &&
    data.window?.kind === 'since_registration' &&
    typeof data.total_actions === 'number' &&
    Number.isSafeInteger(data.total_actions) &&
    data.total_actions > 0 &&
    typeof data.participation === 'number' &&
    Number.isSafeInteger(data.participation) &&
    data.participation >= 0 &&
    data.participation <= data.total_actions &&
    data.non_participation === data.total_actions - data.participation &&
    typeof data.rate === 'number' &&
    Number.isFinite(data.rate) &&
    data.rate >= 0 &&
    data.rate <= 100
  );
}
