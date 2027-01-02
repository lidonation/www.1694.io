import { routeMessagesLayout } from '@/components/providers/RouteMessages';
import { proposalDetailNamespaces } from '@/i18n/clientMessages';

export default routeMessagesLayout([
  ...proposalDetailNamespaces,
  'cycleSummary',
  'fundingFigures',
  'governanceActionCards',
  'governanceActionWork',
]);
