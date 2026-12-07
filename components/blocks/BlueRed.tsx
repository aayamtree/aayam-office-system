// Blue / Red money books (D.6) — ONE look, used on every screen.
// Blue = invoiced (with GST). Red = not invoiced. The word is always shown, so colour is never the only signal.
// Red is never shown to Marketing, Designer or Dispatch: pass showRed={false} for those roles.
import { cn } from '@/lib/utils';
import { formatInr } from './Money';

export type Book = 'blue' | 'red';
const NAME: Record<Book, string> = { blue: 'Blue', red: 'Red' };
const TEXT: Record<Book, string> = { blue: 'text-book-blue', red: 'text-book-red' };
const BAR: Record<Book, string> = { blue: 'bg-book-blue', red: 'bg-book-red' };

/** Small chip: "Blue ₹7,257 due" — for cards, lists and headers. */
export function BookChip({ book, amount, label = 'due', className }: { book: Book; amount: number | null | undefined; label?: string; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs', className)}>
      <span className={cn('font-semibold', TEXT[book])}>{NAME[book]}</span>
      <span className="tabular-nums text-foreground">{formatInr(amount)}</span>
      {label && <span className="text-muted-foreground">{label}</span>}
    </span>
  );
}

/** The colour alone, no amount: "Blue" — e.g. the fixed colour of a money account. */
export function BookTag({ book, className }: { book: Book; className?: string }) {
  return <span className={cn('inline-flex items-center rounded-md border px-1.5 py-0.5 text-xs font-semibold', TEXT[book], className)}>{NAME[book]}</span>;
}

/** One line of the column: "Blue ▬▬▬ ₹2,360 of ₹2,360". */
export function BookLine({ book, paid, total }: { book: Book; paid: number | null | undefined; total: number | null | undefined }) {
  const p = Number(paid || 0), t = Number(total || 0);
  const pct = t > 0 ? Math.min(100, Math.round((p / t) * 100)) : 0;
  const done = t > 0 && p >= t;
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className={cn('w-9 shrink-0 font-semibold', TEXT[book])}>{NAME[book]}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${NAME[book]} ${pct}% paid`}>
        <div className={cn('h-full', BAR[book])} style={{ width: `${pct}%` }} /* ui-ok: bar width is data */ />
      </div>
      <span className="min-w-24 whitespace-nowrap text-right tabular-nums text-muted-foreground">
        {total === null || total === undefined ? '—' : done ? `paid ${formatInr(t)}` : `${formatInr(p)} of ${formatInr(t)}`}
      </span>
    </div>
  );
}

/** The column on order lists: Blue line, then Red line (Red only for money roles). Books with no total are left out. */
export function BookColumn({ blue, red, showRed = true }: { blue?: { paid: number; total: number } | null; red?: { paid: number; total: number } | null; showRed?: boolean }) {
  const hasBlue = !!blue && blue.total > 0;
  const hasRed = showRed && !!red && red.total > 0;
  if (!hasBlue && !hasRed) return <span className="text-xs text-muted-foreground">—</span>;
  return (
    <div className="flex min-w-48 flex-col gap-1">
      {hasBlue && <BookLine book="blue" paid={blue!.paid} total={blue!.total} />}
      {hasRed && <BookLine book="red" paid={red!.paid} total={red!.total} />}
    </div>
  );
}
