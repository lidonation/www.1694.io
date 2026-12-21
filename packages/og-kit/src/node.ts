/**
 * A satori element: the object form of JSX (`{ type, props }`). The kit
 * builds these directly, so neither app needs a JSX transform or React.
 */
export type OgNode =
  string | number | null | undefined | false | OgNode[] | OgElement;

export type OgElement = {
  type: string;
  props: Record<string, unknown> & { children?: OgNode };
};

/** Inline styles; satori supports flexbox and a subset of CSS only. */
export type OgStyle = Record<string, string | number | undefined>;

/** `h('div', { display: 'flex' }, child, child)`; falsy children are dropped. */
export function h(
  type: string,
  style: OgStyle,
  ...children: OgNode[]
): OgElement {
  const kept = children.filter(
    (child) => child !== null && child !== undefined && child !== false,
  );
  return {
    type,
    props: {
      style,
      ...(kept.length === 0
        ? {}
        : { children: kept.length === 1 ? kept[0] : kept }),
    },
  };
}

/** An image element; satori needs explicit width and height. */
export const img = (
  src: string,
  width: number,
  height: number,
  style: OgStyle = {},
) =>
  ({
    type: 'img',
    props: { src, width, height, style: { width, height, ...style } },
  }) satisfies OgElement;
