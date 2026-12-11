import { ActionPageError } from './ActionPageError';

export function GovernanceActionError({
  status,
  id,
}: {
  status: 404 | 503;
  id?: string;
}) {
  return <ActionPageError status={status} id={id} />;
}
