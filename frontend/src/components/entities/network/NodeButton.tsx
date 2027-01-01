'use client';

import { Button } from '@ui-sdk/react/button';
import { cx, focusRing } from '@/components/ui/classes';
import type { NetworkNode } from '@/lib/entityNetwork';
import { nodeName } from '@/lib/entityNetworkView';
import { useSourceName } from '../bodyOfWork/useSourceName';

export type OpenNode = (id: string) => void;

/** The name of a node, which opens its details. */
export function NodeButton({
  node,
  onOpen,
}: {
  node: NetworkNode;
  onOpen: OpenNode;
}) {
  const name = nodeName(node, useSourceName());
  return (
    <Button
      aria-haspopup="dialog"
      onClick={() => onOpen(node.id)}
      className={cx(
        'type-label text-action-primary rounded-small ui-hover:text-action-primary-hover min-h-6 cursor-pointer text-start wrap-anywhere underline decoration-1 underline-offset-4',
        focusRing,
      )}
    >
      {node.kind === 'funder' ? name : <span translate="no">{name}</span>}
    </Button>
  );
}
