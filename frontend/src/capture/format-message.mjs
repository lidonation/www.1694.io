import original from 'weblate-original-formatter';
import { record } from './registry.mjs';
function formatMessage(...args) {
  const result = original(...args);
  record(args[0], result, args[3].locale);
  return result;
}
formatMessage.raw = original.raw;
export default formatMessage;
