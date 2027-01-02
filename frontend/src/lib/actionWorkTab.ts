import type { GovernanceActionDetailRecord } from '@/services/requests/governanceActionDetail.contract';
import { headerDestinations } from '@/components/layout/header.types';

/** The id of the tabs, which a link to Work done scrolls to. */
export const ACTION_TABS_ID = 'action-tabs';

/** Only an enacted treasury withdrawal paid for work that can be shown (#980). */
export const hasWorkDone = ({
  status,
  type,
}: Pick<GovernanceActionDetailRecord, 'status' | 'type'>) =>
  status === 'enacted' && type === 'treasury-withdrawal';

export const workDonePath = (id: string) =>
  `${headerDestinations.onChain}/${id}/work`;
export const isWorkDonePath = (pathname: string | null) =>
  /\/work\/?$/.test(pathname ?? '');

/** Changes the tab and the address together, without loading the page again. */
export function showActionTab(work: boolean) {
  const { pathname } = window.location;
  if (isWorkDonePath(pathname) === work) return;
  const action = pathname.replace(/(?:\/work)?\/?$/, '');
  window.history.pushState(null, '', work ? `${action}/work` : action);
}

export const scrollToActionTabs = () =>
  document.getElementById(ACTION_TABS_ID)?.scrollIntoView();

/** For a link elsewhere on the page: the keyboard goes on from the tabs too. */
export function goToActionTabs() {
  scrollToActionTabs();
  document.getElementById(ACTION_TABS_ID)?.focus({ preventScroll: true });
}
