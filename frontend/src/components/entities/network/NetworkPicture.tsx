'use client';

import {
  memo,
  useDeferredValue,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { useTranslations } from 'next-intl';
import { drag, type D3DragEvent } from 'd3-drag';
import { select } from 'd3-selection';
// Gives a selection its transitions, which d3-zoom brings with it.
import type {} from 'd3-transition';
import {
  zoom,
  zoomIdentity,
  type D3ZoomEvent,
  type ZoomBehavior,
} from 'd3-zoom';
import { cx, focusRing } from '@/components/ui/classes';
import { IconButton } from '@/components/ui/IconButton';
import type { NetworkLink, NetworkNode } from '@/lib/entityNetwork';
import { nodeName, type FilteredNetwork } from '@/lib/entityNetworkView';
import { labelSize, networkLabels } from '@/lib/networkLabels';
import {
  networkBoxes,
  nodeRadius,
  type NetworkPlaces,
  type NetworkShape,
  type Point,
} from '@/lib/networkSizes';
import { useSourceName } from '../bodyOfWork/useSourceName';
import { linkStyles, NodeShape } from './NetworkMarks';

const zoomStep = 1.5;
const panStep = 60;
/** CSS pixels around a node that still pick it. */
const reach = 12;
/** How far beyond its edges the picture moves, as a share of its size. */
const slack = 0.25;
const lines = ['received', 'administered', 'related', 'role'] as const;

type At = (id: string) => Point;

/** One path for all lines of a kind. Lines between the same two nodes curve apart. */
function linePaths(links: NetworkLink[], at: At) {
  const between = new Map<string, number>();
  const paths = { received: '', administered: '', related: '', role: '' };
  for (const { kind, from, to } of links) {
    const [start, end] = [from, to].sort();
    const pair = `${start} ${end}`;
    const nth = between.get(pair) ?? 0;
    between.set(pair, nth + 1);
    const a = at(start);
    const b = at(end);
    const bend = Math.ceil(nth / 2) * (nth % 2 ? 0.3 : -0.3);
    const x = (a.x + b.x) / 2 - (b.y - a.y) * bend;
    const y = (a.y + b.y) / 2 + (b.x - a.x) * bend;
    paths[kind] += nth
      ? `M${a.x} ${a.y}Q${x} ${y} ${b.x} ${b.y}`
      : `M${a.x} ${a.y}L${b.x} ${b.y}`;
  }
  return paths;
}

const Node = memo(function Node({
  node,
  currency,
  x,
  y,
}: Point & { node: NetworkNode; currency: string }) {
  return (
    <g transform={`translate(${x} ${y})`} data-node={node.id}>
      <NodeShape node={node} currency={currency} />
    </g>
  );
});

const Label = memo(function Label({
  text,
  x,
  y,
}: Point & {
  text: string;
}) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <text
        textAnchor="middle"
        dominantBaseline="hanging"
        y="3"
        fontSize={labelSize}
        strokeWidth="3"
        paintOrder="stroke"
        // The names keep their size on the screen while the picture zooms.
        style={{ transform: 'scale(var(--pixel))' }}
        className="fill-text-primary stroke-surface-raised font-semibold"
        data-label
      >
        {text}
      </text>
    </g>
  );
});

export function NetworkPicture({
  shown,
  places,
  shape,
  currency,
}: {
  shown: FilteredNetwork;
  places: NetworkPlaces;
  shape: NetworkShape;
  currency: string;
}) {
  const t = useTranslations('entityDirectory.network');
  const sourceName = useSourceName();
  const { width, height } = networkBoxes[shape];
  const svg = useRef<SVGSVGElement>(null);
  const canvas = useRef<SVGGElement>(null);
  const behavior = useRef<ZoomBehavior<SVGSVGElement, unknown>>(null);
  const [moved, setMoved] = useState<NetworkPlaces>({});
  const [scale, setScale] = useState(1);
  /** The picture's units in one CSS pixel, before any zoom. */
  const [unit, setUnit] = useState(1);
  const at: At = (id) => moved[id] ?? places[id];

  const drawn = useRef({ nodes: shown.nodes, at, currency });
  useEffect(() => {
    drawn.current = { nodes: shown.nodes, at, currency };
  });

  useEffect(() => {
    const element = svg.current!;
    const layer = canvas.current!;
    const picture = select<SVGSVGElement, unknown>(element);
    const pixel = () =>
      width / (element.getBoundingClientRect().width || width);
    const k = () => Number(layer.dataset.scale ?? 1);
    const setPixel = () =>
      layer.style.setProperty('--pixel', String(pixel() / k()));

    const nodeNear = ({ x, y }: Point) => {
      const { nodes, at: place, currency: sizedBy } = drawn.current;
      const near = (reach * pixel()) / k();
      let best: { id: string; gap: number } | undefined;
      for (const node of nodes) {
        const point = place(node.id);
        const gap =
          Math.hypot(point.x - x, point.y - y) - nodeRadius(node, sizedBy);
        if (gap <= near && gap < (best?.gap ?? Infinity))
          best = { id: node.id, gap };
      }
      return best && { id: best.id, ...place(best.id) };
    };

    // Before the zoom, so that a press on a node moves the node and not the picture.
    picture.call(
      drag<SVGSVGElement, unknown>()
        // One finger scrolls the page.
        .touchable(false)
        .container(() => layer as unknown as SVGSVGElement)
        .subject(nodeNear)
        .on(
          'drag',
          ({
            x,
            y,
            subject,
          }: D3DragEvent<SVGSVGElement, unknown, Point & { id: string }>) =>
            setMoved((current) => ({
              ...current,
              [subject.id]: {
                x: Math.max(0, Math.min(width, x)),
                y: Math.max(0, Math.min(height, y)),
              },
            })),
        ),
    );

    const zooming = zoom<SVGSVGElement, unknown>()
      .extent([
        [0, 0],
        [width, height],
      ])
      .scaleExtent([1, 8])
      .translateExtent([
        [-width * slack, -height * slack],
        [width * (1 + slack), height * (1 + slack)],
      ])
      .filter((event: MouseEvent | WheelEvent | TouchEvent) => {
        if ('touches' in event) return event.touches.length > 1;
        if (event.type === 'wheel') return event.ctrlKey || event.metaKey;
        return !event.ctrlKey && event.button === 0;
      })
      .wheelDelta((event) =>
        Math.max(-0.5, Math.min(0.5, -event.deltaY * 0.01)),
      )
      .on('zoom', ({ transform }: D3ZoomEvent<SVGSVGElement, unknown>) => {
        layer.setAttribute('transform', transform.toString());
        layer.dataset.scale = String(transform.k);
        setPixel();
      })
      .on('end', ({ transform }: D3ZoomEvent<SVGSVGElement, unknown>) =>
        setScale(transform.k),
      );
    picture.call(zooming).on('dblclick.zoom', null);
    behavior.current = zooming;

    const resize = () => {
      setUnit(pixel());
      setPixel();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    return () => {
      observer.disconnect();
      picture.interrupt().on('.zoom', null).on('.drag', null);
    };
  }, [width, height]);

  const move = (
    how: (
      behavior: ZoomBehavior<SVGSVGElement, unknown>,
      picture: Parameters<ZoomBehavior<SVGSVGElement, unknown>['scaleBy']>[0],
    ) => void,
    animated = true,
  ) => {
    if (!behavior.current || !svg.current) return;
    const picture = select<SVGSVGElement, unknown>(svg.current);
    const still =
      !animated || matchMedia('(prefers-reduced-motion: reduce)').matches;
    how(behavior.current, still ? picture : picture.transition().duration(200));
  };
  const zoomBy = (factor: number) =>
    move((by, picture) => by.scaleBy(picture, factor));
  const toStart = () => {
    setMoved({});
    move((by, picture) => by.transform(picture, zoomIdentity));
  };
  const panBy = (x: number, y: number) => {
    const step = (panStep * unit) / scale;
    move((by, picture) => by.translateBy(picture, x * step, y * step), false);
  };
  const keys: Record<string, () => void> = {
    ArrowLeft: () => panBy(1, 0),
    ArrowRight: () => panBy(-1, 0),
    ArrowUp: () => panBy(0, 1),
    ArrowDown: () => panBy(0, -1),
    '+': () => zoomBy(zoomStep),
    '=': () => zoomBy(zoomStep),
    '-': () => zoomBy(1 / zoomStep),
    '0': toStart,
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (!Object.hasOwn(keys, event.key)) return;
    event.preventDefault();
    keys[event.key]();
  };

  const paths = linePaths(shown.links, at);
  // The names follow when there is time, so that a drag stays smooth.
  const labelled = useDeferredValue(moved);
  const labels = networkLabels({
    nodes: shown.nodes,
    at: (id) => labelled[id] ?? places[id],
    name: (node) => nodeName(node, sourceName),
    currency,
    pixel: unit / scale,
    width,
  });

  return (
    <div className="border-border-subtle bg-surface-raised rounded-large relative min-w-0 overflow-hidden border">
      <div
        role="application"
        aria-label={t('pictureName', {
          ...shown.count,
          links: shown.links.length,
        })}
        tabIndex={0}
        onKeyDown={onKeyDown}
        className={cx('rounded-large ui-focus:-outline-offset-4', focusRing)}
        data-network-picture
      >
        <svg
          ref={svg}
          viewBox={`0 0 ${width} ${height}`}
          aria-hidden="true"
          // Two fingers are for the picture, and one still scrolls the page.
          className="block h-auto w-full cursor-grab touch-pan-x touch-pan-y select-none active:cursor-grabbing"
        >
          <g ref={canvas} data-layer>
            {lines.map((kind) => (
              <path
                key={kind}
                d={paths[kind]}
                fill="none"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
                data-line={kind}
                {...linkStyles[kind]}
              />
            ))}
            {shown.nodes.map((node) => (
              <Node
                key={node.id}
                node={node}
                currency={currency}
                {...at(node.id)}
              />
            ))}
            {shown.nodes.map((node) => {
              const label = labels.get(node.id);
              const { x, y } = at(node.id);
              return (
                label && (
                  <Label
                    key={node.id}
                    text={label.text}
                    x={x + label.shift}
                    y={y + nodeRadius(node, currency)}
                  />
                )
              );
            })}
          </g>
        </svg>
      </div>
      <div className="gap-space-2 right-space-3 bottom-space-3 absolute flex flex-col">
        <IconButton
          icon="plus"
          label={t('zoomIn')}
          tooltipSide="left"
          onClick={() => zoomBy(zoomStep)}
        />
        <IconButton
          icon="minus"
          label={t('zoomOut')}
          tooltipSide="left"
          onClick={() => zoomBy(1 / zoomStep)}
        />
        <IconButton
          icon="rotate-ccw"
          label={t('toStart')}
          tooltipSide="left"
          onClick={toStart}
        />
      </div>
    </div>
  );
}
