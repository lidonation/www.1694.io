import type { ComponentProps, ReactNode } from 'react';
import type { Button as UiButton } from '@ui-sdk/react/button';
import type { Input } from '@ui-sdk/react/input';
import type { IconName } from './icon.types';

// Forces a drawn state on `/dev/components`, where the boards are compared.
export type PreviewState = 'hover' | 'focus';

type NativeButtonProps = Omit<
  ComponentProps<typeof UiButton>,
  'render' | 'children' | 'className' | 'style'
>;

type ButtonCommon = NativeButtonProps & {
  children: ReactNode;
  fullWidth?: boolean;
  'data-preview'?: PreviewState;
};

type ButtonTarget =
  { href?: undefined; external?: never } | { href: string; external?: boolean };

export type ButtonVariant = 'primary' | 'secondary' | 'text' | 'destructive';
type PendingButtonVariant = 'primary' | 'destructive';

export type ButtonProps = ButtonCommon &
  ButtonTarget &
  (
    | {
        variant?: PendingButtonVariant;
        // Waiting on something outside the page, such as the wallet.
        pending?: boolean;
        pendingLabel?: ReactNode;
      }
    | {
        variant: Exclude<ButtonVariant, PendingButtonVariant>;
        pending?: never;
        pendingLabel?: never;
      }
  );

export type IconButtonProps = Omit<NativeButtonProps, 'aria-label'> & {
  icon: IconName;
  label: string;
  tooltipSide?: 'top' | 'right' | 'bottom' | 'left';
  'data-preview'?: PreviewState;
};

export type LinkProps = Omit<
  ComponentProps<'a'>,
  'href' | 'target' | 'rel' | 'className' | 'style' | 'children'
> & {
  href: string;
  children: ReactNode;
  external?: boolean;
  arrow?: boolean;
  // Inside a sentence: keeps the line height instead of the 24px target.
  inline?: boolean;
  'data-preview'?: PreviewState;
};

type InputProps = Omit<
  ComponentProps<typeof Input>,
  'className' | 'style' | 'render' | 'children' | 'id'
>;

export type FieldProps = InputProps & {
  label: ReactNode;
  description?: ReactNode;
  error?: ReactNode;
  'data-preview'?: PreviewState;
};

export type SearchFieldProps = Omit<InputProps, 'type' | 'placeholder'> & {
  labelVisible?: boolean;
  clearLabel?: string;
  label: string;
  placeholder: string;
  // With a controlled `value`, shows a clear button while there is a query.
  onClear?: () => void;
  'data-preview'?: PreviewState;
};

export type SelectOption = { value: string; label: string; group?: string };

export type SelectButtonProps = {
  // Visually hidden: the button shows the current value, as drawn.
  label: string;
  // Writes the label before the value, as in "Status: Inactive".
  showLabel?: boolean;
  labelAboveOnMobile?: boolean;
  options: SelectOption[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  name?: string;
  disabled?: boolean;
  'data-preview'?: PreviewState;
};

export type MultiSelectButtonProps = Omit<
  SelectButtonProps,
  | 'value'
  | 'defaultValue'
  | 'onValueChange'
  | 'labelAboveOnMobile'
  | 'showLabel'
  | 'name'
> & {
  value: string[];
  // In the order of the options. Never empty: the last choice cannot be removed.
  onValueChange: (value: string[]) => void;
  // What the button shows for more than one choice, as in "2 selected".
  summary: (count: number) => string;
};

export type CheckboxProps = {
  label: string;
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  name?: string;
  disabled?: boolean;
};

/** A choice; its description is read after its name. */
export type RadioOption = SelectOption & { description?: string };

export type RadioGroupProps = {
  horizontal?: boolean;
  // Boxes the choices side by side, for a first question with descriptions.
  cards?: boolean;
  label: string;
  error?: ReactNode;
  required?: boolean;
  options: RadioOption[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  name?: string;
  disabled?: boolean;
};

export type FilterChipProps = Omit<
  NativeButtonProps,
  'aria-label' | 'onClick'
> & {
  label: string;
  onRemove: () => void;
  'data-preview'?: PreviewState;
};

export interface SwitchProps {
  /** Omit when a visible <label> wraps the switch. */
  label?: string;
  descriptionId?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}
