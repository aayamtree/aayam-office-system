// Shared building blocks (D.10.1, 23 Nov 2026). Every screen uses these; do not hand-make look-alikes.
export { Money, formatInr } from './Money';
export { BookChip, BookTag, BookLine, BookColumn } from './BlueRed';
export type { Book } from './BlueRed';
export { StatusBadge } from './StatusBadge';
export type { BadgeTone } from './StatusBadge';
export { PageHeader } from './PageHeader';
export type { MoreItem } from './PageHeader';
export { RowActions } from './RowActions';
export { StatCard, StatTile } from './StatCard';
export { LoadingState, EmptyState, ErrorState } from './EmptyState';
