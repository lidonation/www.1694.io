import { readFileSync } from 'node:fs';

const read = (name) =>
  JSON.parse(
    readFileSync(new URL(`../cypress/fixtures/${name}`, import.meta.url)),
  );

// One data contract for standalone profile journeys and the full CI archive.
export function entityProfileData() {
  const profile = read('entity-profile.json');
  const action = read('governance-action-route.json').record;
  profile.governanceActions.data[0] = {
    ...profile.governanceActions.data[0],
    id: action.id,
    title: action.title,
    type: 'info',
    status: 'voting',
  };
  return {
    profile,
    managed: managedEntityProfile(profile),
    record: read('entity-record.json'),
  };
}

/** kijani-labs claimed, with two wallet links in force (spec 18 section 7). */
export function managedEntityProfile(
  profile = read('entity-profile.json'),
  status = 'claimed_wallet_linked',
) {
  const wallet = (n) => ({
    stakeAddress: `stake_test1uq${String(n).repeat(50)}`,
    action: {
      id: `gov_action1${'q'.repeat(50)}${n}`,
      title: `Work plan ${n}`,
    },
    method: 'signed_message',
    provedAt: '2026-11-20',
    sharedWithActions: 0,
  });
  return {
    ...profile,
    slug: 'kijani-managed',
    identity: {
      ...profile.identity,
      status: {
        value: status,
        source: 'public_record',
        recordedOn: status === 'unclaimed' ? '2026-12-05' : '2026-11-14',
      },
    },
    linkedWallets: [wallet(1), wallet(2)],
  };
}
