import { Module } from '@nestjs/common';
import {
  actionRef,
  GatewayActions,
  type GatewayAction,
} from '../src/governance/gateway-actions';

/** An open info action at `<tx hash>#<index>`; overrides fill in the rest. */
export const chainAction = (
  ref: string,
  overrides: Partial<GatewayAction> = {},
): GatewayAction => {
  const [txHash, index = '0'] = ref.split('#');
  return {
    id: ref,
    tx_hash: txHash,
    cert_index: Number(index),
    governance_type: 'info_action',
    status: null,
    deposit: '100000000000',
    return_address: null,
    submitted_epoch: 690,
    submitted_at: '2026-11-01T00:00:00Z',
    expiration: 999,
    ratified_epoch: null,
    enacted_epoch: null,
    dropped_epoch: null,
    expired_epoch: null,
    anchor_url: 'https://example.org/action.jsonld',
    anchor_hash: txHash,
    ...overrides,
  };
};

/**
 * A gateway answering from `actions`, read on every call so a spec can change
 * them; `documents` holds the matching anchor document of each action by its reference.
 */
export function fakeGateway(
  actions: GatewayAction[] = [],
  documents: Record<string, unknown> = {},
) {
  const snapshot = () =>
    Promise.resolve({
      actions,
      byRef: new Map(actions.map((a) => [actionRef(a), a])),
      updatedAt: new Date().toISOString(),
      epoch: 700,
    });
  const anchor = (a: GatewayAction) => {
    const document = documents[actionRef(a)];
    return Promise.resolve(
      document === undefined
        ? { state: null, document: null }
        : { state: 'match', document },
    );
  };
  return {
    snapshot,
    find: async (ref: string) =>
      (await snapshot()).byRef.get(ref.toLowerCase()) ?? null,
    anchor,
    anchorOrThrow: anchor,
    withdrawals: () => Promise.resolve([]),
    description: () => Promise.resolve(null),
    epochBounds: () => Promise.resolve(new Map()),
    warm: () => Promise.resolve(),
  } as unknown as GatewayActions;
}

/** Stands in for GatewayActionsModule, so no gateway or Redis is reached. */
export function fakeGatewayModule(gateway: GatewayActions) {
  @Module({
    providers: [{ provide: GatewayActions, useValue: gateway }],
    exports: [GatewayActions],
  })
  class FakeGatewayActionsModule {}
  return FakeGatewayActionsModule;
}
