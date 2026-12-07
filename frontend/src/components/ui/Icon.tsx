import {
  Bell,
  House,
  Languages,
  Menu,
  Monitor,
  Moon,
  Sun,
  Wallet,
  ArrowDown,
  ArrowLeftRight,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Check,
  Copy,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  CircleAlert,
  CircleCheck,
  CircleX,
  Heart,
  Image,
  Info,
  LoaderCircle,
  LockKeyhole,
  MessageCircle,
  Rocket,
  Search,
  ThumbsDown,
  ThumbsUp,
  Settings,
  TriangleAlert,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import type { IconName, IconProps } from './icon.types';

export type { IconName, IconProps, IconSize } from './icon.types';

const icons = {
  bell: Bell,
  house: House,
  languages: Languages,
  menu: Menu,
  monitor: Monitor,
  moon: Moon,
  sun: Sun,
  wallet: Wallet,
  'arrow-down': ArrowDown,
  'arrow-left-right': ArrowLeftRight,
  'arrow-right': ArrowRight,
  'arrow-up': ArrowUp,
  'arrow-up-right': ArrowUpRight,
  check: Check,
  copy: Copy,
  'chevron-down': ChevronDown,
  'chevron-left': ChevronLeft,
  'chevron-right': ChevronRight,
  circle: Circle,
  'circle-alert': CircleAlert,
  'circle-check': CircleCheck,
  'circle-x': CircleX,
  heart: Heart,
  image: Image,
  info: Info,
  'loader-circle': LoaderCircle,
  lock: LockKeyhole,
  'message-circle': MessageCircle,
  rocket: Rocket,
  search: Search,
  'thumbs-down': ThumbsDown,
  'thumbs-up': ThumbsUp,
  settings: Settings,
  'triangle-alert': TriangleAlert,
  users: Users,
  x: X,
} satisfies Record<IconName, LucideIcon>;

export function Icon({ name, size, label }: IconProps) {
  const Glyph = icons[name];
  const accessibleLabel = label?.trim() || undefined;

  return (
    <Glyph
      size={size}
      className="shrink-0"
      focusable="false"
      role={accessibleLabel ? 'img' : undefined}
      aria-label={accessibleLabel}
      aria-hidden={accessibleLabel ? undefined : true}
    />
  );
}
