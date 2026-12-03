import type { ActionSearchParams } from './governanceActionParams';

export function actionListDroppedValues(
  input: ActionSearchParams,
  dropped: string[],
) {
  return dropped.map((key) => {
    const values = input[key];
    const value = (
      Array.isArray(values) ? values.join(', ') : (values ?? '')
    ).slice(0, 160);
    return `${key.slice(0, 80)}=${value}`;
  });
}
