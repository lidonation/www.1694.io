import type { NetworkView } from './entityNetwork';
import { drawnNetwork } from './entityNetworkView';
import type { LayoutRequest } from './networkLayout.worker';
import type { NetworkPlaces, NetworkShape } from './networkSizes';

const placed = new WeakMap<
  NetworkView,
  Partial<Record<NetworkShape, NetworkPlaces>>
>();

function placeInWorker(request: LayoutRequest, signal: AbortSignal) {
  return new Promise<NetworkPlaces>((resolve, reject) => {
    const worker = new Worker(
      new URL('./networkLayout.worker.ts', import.meta.url),
    );
    worker.onmessage = ({ data }: MessageEvent<NetworkPlaces>) => {
      worker.terminate();
      resolve(data);
    };
    worker.onerror = () => {
      worker.terminate();
      reject(new Error('The network layout worker failed'));
    };
    signal.addEventListener(
      'abort',
      () => {
        worker.terminate();
        reject(signal.reason);
      },
      { once: true },
    );
    worker.postMessage(request);
  });
}

/**
 * Where each node of the whole network goes, whatever the filters hide. It could
 * block a phone for a second, so a worker does it, or the page itself where there are no workers.
 */
export async function placeNetwork(
  view: NetworkView,
  shape: NetworkShape,
  signal: AbortSignal,
) {
  const known = placed.get(view)?.[shape];
  if (known) return known;
  const request = { network: drawnNetwork(view), shape };
  const places = await placeInWorker(request, signal).catch(async () => {
    signal.throwIfAborted();
    const { layoutNetwork } = await import('./networkLayout');
    return layoutNetwork(request.network, shape);
  });
  placed.set(view, { ...placed.get(view), [shape]: places });
  return places;
}
