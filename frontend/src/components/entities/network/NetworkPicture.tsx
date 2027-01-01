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
import { cx, focusRing } from '@/components/ui/classes';
import { IconButton } from '@/components/ui/IconButton';
import type { NetworkLink, NetworkNode } from '@/lib/entityNetwork';
import { nodeName, type FilteredNetwork } from '@/lib/entityNetworkView';
import { prefersReducedMotion } from '@/lib/motion';
import { labelSize, networkLabels } from '@/lib/networkLabels';
import {
  networkBoxes,
  nodeRadius,
  type NetworkPlaces,
  type NetworkShape,
  type Point,
} from '@/lib/networkSizes';
import {
  centreOn,
  inView,
  panBy,
  startView,
  zoomBy,
  type PictureView,
} from '@/lib/panZoom';
import { useSourceName } from '../bodyOfWork/useSourceName';
import { linkStyles, NodeShape } from './NetworkMarks';
import type { OpenNode } from './NodeButton';

const zoomStep = 1.5;
const panStep = 60;
/** CSS pixels around a node that still pick it. */
const reach = 12;
const zoomTime = 200;
/** CSS pixels that a press may move and still be a press. */
const steady = 4;
/** The zoom at which a search shows what it found. */
const matchScale = 2;
const faded = 0.2;
const lines = ['received', 'administered', 'related', 'role'] as const;

type At = (id: string) => Point;

/** One path for all lines of a kind, those of the selected node apart. Lines between the same two nodes curve apart. */
function linePaths(links: NetworkLink[], at: At, selected?: string) {
  const between = new Map<string, number>();
  const none = { received: '', administered: '', related: '', role: '' };
  const paths = { direct: { ...none }, others: { ...none } };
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
    const group =
      !selected || from === selected || to === selected ? 'direct' : 'others';
    paths[group][kind] += nth
      ? `M${a.x} ${a.y}Q${x} ${y} ${b.x} ${b.y}`
      : `M${a.x} ${a.y}L${b.x} ${b.y}`;
  }
  return paths;
}

const Node = memo(function Node({
  node,
  currency,
  selected,
  fades,
  x,
  y,
}: Point & {
  node: NetworkNode;
  currency: string;
  selected: boolean;
  fades: boolean;
}) {
  return (
    <g
      transform={`translate(${x} ${y})`}
      data-node={node.id}
      data-faded={fades || undefined}
      opacity={fades ? faded : undefined}
      className="cursor-pointer"
    >
      {selected && (
        <circle
          data-selected
          r={
            nodeRadius(node, currency) * (node.kind === 'funder' ? 1.4 : 1) + 5
          }
          strokeWidth="3"
          vectorEffect="non-scaling-stroke"
          className="stroke-action-primary fill-none"
        />
      )}
      <NodeShape node={node} currency={currency} />
    </g>
  );
});

const Label = memo(function Label({
  text,
  fades,
  x,
  y,
}: Point & {
  text: string;
  fades: boolean;
}) {
  return (
    <g transform={`translate(${x} ${y})`} opacity={fades ? faded : undefined}>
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
  selected,
  match,
  onOpen,
  onClose,
}: {
  shown: FilteredNetwork;
  places: NetworkPlaces;
  shape: NetworkShape;
  currency: string;
  /** The node whose details are open. */
  selected?: string;
  /** What a search found first. */
  match?: string;
  onOpen: OpenNode;
  onClose: () => void;
}) {
  const t = useTranslations('entityDirectory.network');
  const sourceName = useSourceName();
  const { width, height } = networkBoxes[shape];
  const svg = useRef<SVGSVGElement>(null);
  const canvas = useRef<SVGGElement>(null);
  const [moved, setMoved] = useState<NetworkPlaces>({});
  const [scale, setScale] = useState(1);
  /** The picture's units in one CSS pixel, before any zoom. */
  const [unit, setUnit] = useState(1);
  const at: At = (id) => moved[id] ?? places[id];

  const drawn = useRef({ nodes: shown.nodes, at, currency, onOpen });
  useEffect(() => {
    drawn.current = { nodes: shown.nodes, at, currency, onOpen };
  });
  const motion = useRef<{
    go: (to: (from: PictureView) => PictureView, animated?: boolean) => void;
  }>(null);

  useEffect(() => {
    const box = { width, height };
    const element = svg.current!;
    const layer = canvas.current!;
    const stop = new AbortController();
    const { signal } = stop;
    let view = startView;
    /** Where a running zoom ends, so that quick presses add up. */
    let target = view;
    let frame = 0;
    let settled = 0;
    let dragged = false;

    const bounds = () => element.getBoundingClientRect();
    const pixel = () => width / (bounds().width || width);
    const setPixel = () =>
      layer.style.setProperty('--pixel', String(pixel() / view.k));
    const show = (next: PictureView) => {
      view = next;
      const { x, y, k } = view;
      layer.setAttribute('transform', `translate(${x},${y}) scale(${k})`);
      setPixel();
      // The names are chosen again once the picture rests.
      clearTimeout(settled);
      settled = window.setTimeout(() => setScale(view.k), 100);
    };
    const jump = (next: PictureView) => {
      cancelAnimationFrame(frame);
      target = next;
      show(next);
    };
    const go = (to: (from: PictureView) => PictureView, animated = true) => {
      const from = view;
      const next = to(target);
      const still = !animated || prefersReducedMotion();
      jump(still ? next : from);
      if (still) return;
      target = next;
      const began = performance.now();
      const step = (now: number) => {
        const done = Math.min(1, Math.max(0, (now - began) / zoomTime));
        const part = (key: keyof PictureView) =>
          from[key] + (next[key] - from[key]) * done;
        show(done < 1 ? { x: part('x'), y: part('y'), k: part('k') } : next);
        if (done < 1) frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    };
    motion.current = { go };

    /** A point of the window in the picture's units, before its zoom. */
    const inBox = ({
      clientX,
      clientY,
    }: {
      clientX: number;
      clientY: number;
    }) => {
      const { left, top } = bounds();
      return { x: (clientX - left) * pixel(), y: (clientY - top) * pixel() };
    };
    const nodeNear = (point: Point) => {
      const { nodes, at: place, currency: sizedBy } = drawn.current;
      const x = (point.x - view.x) / view.k;
      const y = (point.y - view.y) / view.k;
      let best: { id: string; gap: number } | undefined;
      for (const node of nodes) {
        const centre = place(node.id);
        const gap =
          Math.hypot(centre.x - x, centre.y - y) - nodeRadius(node, sizedBy);
        if (gap * view.k <= reach * pixel() && gap < (best?.gap ?? Infinity))
          best = { id: node.id, gap };
      }
      return best && { id: best.id, ...place(best.id) };
    };

    // One finger scrolls the page, so only a mouse or a pen moves a node or the picture.
    element.addEventListener(
      'pointerdown',
      (event) => {
        dragged = false;
        if (event.pointerType === 'touch' || event.button || event.ctrlKey)
          return;
        const start = inBox(event);
        const from = view;
        const node = nodeNear(start);
        const pressed = new AbortController();
        const options = { signal: AbortSignal.any([signal, pressed.signal]) };
        const end = () => pressed.abort();
        window.addEventListener(
          'pointermove',
          (moving) => {
            if (moving.pointerId !== event.pointerId) return;
            const now = inBox(moving);
            const dx = now.x - start.x;
            const dy = now.y - start.y;
            dragged ||= Math.hypot(dx, dy) > steady * pixel();
            if (!dragged) return;
            if (!node) return jump(panBy(from, dx, dy, box));
            const x = Math.max(0, Math.min(width, node.x + dx / view.k));
            const y = Math.max(0, Math.min(height, node.y + dy / view.k));
            setMoved((current) => ({ ...current, [node.id]: { x, y } }));
          },
          options,
        );
        window.addEventListener('pointerup', end, options);
        window.addEventListener('pointercancel', end, options);
      },
      { signal },
    );

    // A tap is a click too, and a finger that scrolls the page is none.
    element.addEventListener(
      'click',
      (event) => {
        const node = dragged ? undefined : nodeNear(inBox(event));
        if (node) drawn.current.onOpen(node.id);
      },
      { signal },
    );

    let fingers: (Point & { apart: number }) | undefined;
    const pinch = (event: TouchEvent) => {
      if (event.touches.length !== 2) return undefined;
      const [a, b] = [inBox(event.touches[0]), inBox(event.touches[1])];
      return {
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2,
        apart: Math.hypot(a.x - b.x, a.y - b.y) || 1,
      };
    };
    const hold = (event: TouchEvent) => {
      fingers = pinch(event);
    };
    for (const type of ['touchstart', 'touchend', 'touchcancel'] as const)
      element.addEventListener(type, hold, { signal, passive: true });
    element.addEventListener(
      'touchmove',
      (event) => {
        const now = pinch(event);
        if (!now || !fingers || !event.cancelable) return;
        event.preventDefault();
        const zoomed = zoomBy(view, now.apart / fingers.apart, fingers, box);
        jump(panBy(zoomed, now.x - fingers.x, now.y - fingers.y, box));
        fingers = now;
      },
      { signal, passive: false },
    );
    element.addEventListener(
      'wheel',
      (event) => {
        if (!event.ctrlKey && !event.metaKey) return;
        event.preventDefault();
        const turned = event.deltaY * (event.deltaMode ? 20 : 1) * 0.01;
        const factor = 2 ** -Math.max(-0.5, Math.min(0.5, turned));
        jump(zoomBy(view, factor, inBox(event), box));
      },
      { signal, passive: false },
    );

    const resize = () => {
      setUnit(pixel());
      setPixel();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    return () => {
      stop.abort();
      observer.disconnect();
      cancelAnimationFrame(frame);
      clearTimeout(settled);
    };
  }, [width, height]);

  // A search moves to what it found first. A node opened elsewhere only comes into view.
  const visible = selected && shown.nodes.some(({ id }) => id === selected);
  useEffect(() => {
    const box = { width, height };
    const place = match && drawn.current.at(match);
    if (place)
      motion.current?.go((view) => centreOn(view, place, matchScale, box));
  }, [match, width, height]);
  useEffect(() => {
    const box = { width, height };
    const place = visible && drawn.current.at(selected);
    if (place)
      motion.current?.go((view) =>
        inView(view, place, box) ? view : centreOn(view, place, view.k, box),
      );
  }, [visible, selected, width, height]);

  const box = { width, height };
  const zoom = (factor: number) =>
    motion.current?.go((view) =>
      zoomBy(view, factor, { x: width / 2, y: height / 2 }, box),
    );
  const toStart = () => {
    setMoved({});
    motion.current?.go(() => startView);
  };
  const pan = (x: number, y: number) =>
    motion.current?.go(
      (view) => panBy(view, x * panStep * unit, y * panStep * unit, box),
      false,
    );
  const keys: Record<string, () => void> = {
    ArrowLeft: () => pan(1, 0),
    ArrowRight: () => pan(-1, 0),
    ArrowUp: () => pan(0, 1),
    ArrowDown: () => pan(0, -1),
    '+': () => zoom(zoomStep),
    '=': () => zoom(zoomStep),
    '-': () => zoom(1 / zoomStep),
    '0': toStart,
    ...(selected && { Escape: onClose }),
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (!Object.hasOwn(keys, event.key)) return;
    event.preventDefault();
    keys[event.key]();
  };

  const marked = visible ? selected : undefined;
  const near = new Set(
    marked &&
      shown.links
        .filter(({ from, to }) => from === marked || to === marked)
        .flatMap(({ from, to }) => [from, to])
        .concat(marked),
  );
  const fades = (id: string) => marked !== undefined && !near.has(id);
  const paths = linePaths(shown.links, at, marked);
  // The names follow when there is time, so that a drag stays smooth.
  const labelled = useDeferredValue(moved);
  const labels = networkLabels({
    nodes: shown.nodes,
    at: (id) => labelled[id] ?? places[id],
    name: (node) => nodeName(node, sourceName),
    first: near,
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
            {(marked
              ? (['others', 'direct'] as const)
              : (['direct'] as const)
            ).flatMap((group) =>
              lines.map((kind) => (
                <path
                  key={`${group} ${kind}`}
                  d={paths[group][kind]}
                  opacity={group === 'others' ? faded : undefined}
                  fill="none"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                  data-line={kind}
                  {...linkStyles[kind]}
                />
              )),
            )}
            {shown.nodes.map((node) => (
              <Node
                key={node.id}
                node={node}
                currency={currency}
                selected={node.id === marked}
                fades={fades(node.id)}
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
                    fades={fades(node.id)}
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
          onClick={() => zoom(zoomStep)}
        />
        <IconButton
          icon="minus"
          label={t('zoomOut')}
          tooltipSide="left"
          onClick={() => zoom(1 / zoomStep)}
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
