import {
  actionListKeys,
  type ActionSearchParams,
} from './governanceActionParams';

const truncate = (text: string, max: number) =>
  Array.from(text).slice(0, max).join('');

// Name only the list's own filters; unknown keys (utm_source, fbclid) are
// dropped from the read and the address without a warning.
export function actionListDroppedValues(
  input: ActionSearchParams,
  dropped: string[],
) {
  return dropped
    .filter((key) => (actionListKeys as readonly string[]).includes(key))
    .map((key) => {
      const values = input[key];
      const value = Array.isArray(values) ? values.join(', ') : (values ?? '');
      return `${key}=${truncate(value, 160)}`;
    });
}
