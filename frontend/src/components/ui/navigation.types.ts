import type { MouseEventHandler, ReactElement, ReactNode } from 'react';
import type { PreviewState } from './controls.types';

export type TabItem = {
  value: string;
  label: string;
  content: ReactNode;
  keepMounted?: boolean;
  disabled?: boolean;
};

export type TabsProps = {
  // Names the tab list for assistive technology.
  label: string;
  tabs: TabItem[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  // Hides the tab list below this width; another control must set `value` there.
  listFrom?: 'md';
};

// A level without `href` has no page of its own and renders as plain text.
export type BreadcrumbItem = {
  label: string;
  sourceLanguage?: string;
  href?: string;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
  /** Dropped below 768 px, like the first crumb on a phone (page 28). */
  hideOnPhone?: boolean;
};

export type BreadcrumbsProps = {
  // The last item is the current page.
  items: BreadcrumbItem[];
  // Only when a page shows more than one trail.
  label?: string;
};

export type MenuItemData = {
  value: string;
  label: string;
  href?: string;
  disabled?: boolean;
};

type MenuCommon = {
  trigger: ReactNode;
  // Needed when the trigger shows no text of its own.
  triggerLabel?: string;
  items: MenuItemData[];
  align?: 'start' | 'end';
  'data-preview'?: PreviewState;
};

export type MenuProps = MenuCommon &
  (
    | {
        // A choice menu: one row is selected and carries the check.
        selected: string;
        onSelect: (value: string) => void;
      }
    | {
        selected?: never;
        onSelect?: (value: string) => void;
      }
  );

export type PaginationProps = {
  label?: string;
  page?: number;
  defaultPage?: number;
  /** In sequential mode, this is the last reachable page, not the total. */
  pageCount: number;
  onPageChange?: (page: number) => void;
  // With it, pages are links that work before JavaScript loads.
  getHref?: (page: number) => string;
  disabled?: boolean;
  /** Hide numbered pages and shorten the summary below 768px. */
  compactOnMobile?: boolean;
} & (
  | { sequential?: false; pageSize: number; busy?: never }
  | { sequential: true; pageSize?: never; busy?: boolean }
);

export type SortDirection = 'ascending' | 'descending';

export type TableColumn<Row> = {
  sortKey?: string;
  key: string;
  header: string;
  cell: (row: Row) => ReactNode;
  align?: 'start' | 'end';
  // IDs and figures use the mono face.
  mono?: boolean;
  // Long text ends at the column edge.
  truncate?: boolean;
  width?: string;
  sortable?: boolean;
  /** Responsive column visibility and width, shared by header and cells. */
  className?: string;
  sortFromDesktop?: boolean;
  // Shown in secondary text for an empty value, like "No name provided".
  fallback?: string;
};

export type TableSort = { key: string; direction: SortDirection };

export type TableProps<Row> = {
  caption: string;
  columns: TableColumn<Row>[];
  rows: Row[];
  getRowKey: (row: Row) => string;
  sort?: TableSort;
  // Makes sortable headers buttons.
  onSortChange?: (key: string) => void;
  'data-preview-row'?: string;
  /** `dense`: 48px rows sized to their content, and a first column that stays in view. */
  density?: 'default' | 'compact' | 'dense';
  tableFrom?: 'md' | 'lg';
  cardColumns?: 1 | 2;
  getRowTestId?: (row: Row) => string;
  getRowClassName?: (row: Row) => string;
  renderCard?: (row: Row) => ReactNode;
  /**
   * Name the scroll wrapper as a region (default). Turn off when an enclosing
   * landmark already carries the caption, or the two duplicate each other.
   */
  scrollRegion?: boolean;
  /**
   * Let the table grow to its rows instead of the shared scroll-height cap,
   * for paged lists where the page itself should scroll.
   */
  fullHeight?: boolean;
};

export type ModalProps = {
  dismissible?: boolean;
  finalFocus?: () => HTMLElement | null;
  size?: 'default' | 'wallet' | 'preferences' | 'rationale' | 'drawer' | 'full';
  noteDialog?: boolean;
  focusTitle?: boolean;
  hideCloseButton?: boolean;
  largeTargets?: boolean;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  // Rendered as the dialog's only heading, an h2.
  title: string;
  titleAccessory?: ReactNode;
  // Opens the modal; omit when the screen controls `open` itself.
  trigger?: ReactElement;
  children: ReactNode;
  actions?: ReactNode;
};
