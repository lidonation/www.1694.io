import type {
  ComponentProps,
  CSSProperties,
  ReactNode,
  RefObject,
} from 'react';
import type { ButtonProps } from './controls.types';

export type StatusKind = 'neutral' | 'info' | 'success' | 'warning' | 'danger';
export type BadgeProps = { kind: StatusKind; children: string };
export type NetworkLabelProps = { network: 'mainnet' | 'preview' };
export type AlertProps = {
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
  children: string;
  cardRef: RefObject<HTMLElement | null>;
};
export type InfoBubbleGeometry = CSSProperties & {
  '--info-card-width': string;
};
