export type IconName =
  | 'bell'
  | 'house'
  | 'languages'
  | 'menu'
  | 'monitor'
  | 'moon'
  | 'sun'
  | 'wallet'
  | 'arrow-down'
  | 'arrow-left-right'
  | 'arrow-right'
  | 'arrow-up'
  | 'arrow-up-right'
  | 'check'
  | 'copy'
  | 'chevron-down'
  | 'chevron-left'
  | 'chevron-right'
  | 'circle'
  | 'circle-alert'
  | 'circle-check'
  | 'circle-x'
  | 'heart'
  | 'image'
  | 'info'
  | 'loader-circle'
  | 'lock'
  | 'message-circle'
  | 'rocket'
  | 'search'
  | 'thumbs-down'
  | 'thumbs-up'
  | 'settings'
  | 'triangle-alert'
  | 'users'
  | 'x';

export type IconSize = 16 | 20 | 24;

export type IconProps = {
  name: IconName;
  size: IconSize;
  label?: string;
};
