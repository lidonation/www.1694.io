import type { NetworkView } from './entityNetwork';
import { layoutNetwork } from './networkLayout';
import type { NetworkShape } from './networkSizes';

export type LayoutRequest = {
  network: Pick<NetworkView, 'nodes' | 'links'>;
  shape: NetworkShape;
};

self.onmessage = ({ data }: MessageEvent<LayoutRequest>) =>
  self.postMessage(layoutNetwork(data.network, data.shape));
