import type {
  ComponentProps,
  CSSProperties,
  ReactNode,
  RefObject,
} from 'react';
import type { ButtonProps } from './controls.types';

export type StatusKind = 'neutral' | 'info' | 'success' | 'warning' | 'danger';
export type BadgeMark = 'dot' | 'square' | 'dash' | 'ring' | 'tick';
export type BadgeProps = {
  kind: StatusKind;
  children: string;
  /** Overrides the mark the kind implies, where the shape itself carries meaning. */
  mark?: BadgeMark;
  /** Border and no fill, for a label that says something is absent. */
  outlined?: boolean;
};
export type NetworkLabelProps = { network: 'mainnet' | 'preview' };
export type AlertProps = {
  announce?: boolean;
  kind: Exclude<StatusKind, 'neutral'>;
  title: ReactNode;
  children: ReactNode;
};
export type StatePanelProps = {
  title: string;
  children: ReactNode;
  headingLevel?: 1 | 2 | 3;
  variant?: 'panel' | 'page';
  actions?:
    readonly [] | readonly [ButtonProps] | readonly [ButtonProps, ButtonProps];
};
export type LoadingPlaceholderProps = {
  label: string;
  children: ReactNode;
};
export type SkeletonProps = Pick<ComponentProps<'div'>, 'className'>;
export type InfoBubbleProps = {
  label: string;
  title: string;
  children: ReactNode;
  cardRef: RefObject<HTMLElement | null>;
};
export type InfoBubbleGeometry = CSSProperties & {
  '--info-card-width': string;
};
