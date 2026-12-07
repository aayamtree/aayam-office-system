// Number tile (D.10.1). Every number opens the list behind it (href). A number that cannot be opened does not belong.
import Link from 'next/link';
import { cn } from '@/lib/utils';

export function StatCard({ label, value, hint, href, tone = 'plain' }: {
  label: string;
  /** Already formatted (use formatInr). null / undefined = could not load → shows "—" */
  value: React.ReactNode | null | undefined;
  hint?: string;
  href: string;
  tone?: 'plain' | 'good' | 'warning' | 'bad' | 'blue' | 'red';
}) {
  const t = { plain: 'text-foreground', good: 'text-success', warning: 'text-warning', bad: 'text-destructive', blue: 'text-book-blue', red: 'text-book-red' }[tone];
  return (
    <Link href={href} className="flex min-w-40 flex-col gap-1 rounded-lg border bg-card px-4 py-3 transition-colors hover:border-primary/40">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className={cn('text-lg font-semibold tabular-nums', t)}>{value ?? '—'}</span>
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </Link>
  );
}

/** Plain number tile for a page's own summary (D.10.4). With onClick it filters the list below
 *  (chosen = light blue). Colour only the number, and only when it needs attention (n > 0). */
export function StatTile({ label, value, hint, tone = 'plain', onClick, active }: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  /** blue / red = a Blue or Red book amount: the label and the number both take the book's colour. */
  tone?: 'plain' | 'good' | 'warning' | 'bad' | 'blue' | 'red';
  onClick?: () => void;
  active?: boolean;
}) {
  const t = { plain: 'text-foreground', good: 'text-success', warning: 'text-warning', bad: 'text-destructive', blue: 'text-book-blue', red: 'text-book-red' }[tone];
  const book = tone === 'blue' || tone === 'red';
  const cls = cn('flex flex-col gap-0.5 rounded-md border p-3 text-left', active ? 'border-primary bg-accent' : 'border-border bg-card', onClick && !active && 'transition-colors hover:bg-muted');
  const inner = (<>
    <span className={cn('text-xs font-medium', book ? t : 'text-muted-foreground')}>{label}</span>
    <span className={cn('text-xl font-semibold tabular-nums', t)}>{value}</span>
    {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
  </>);
  return onClick
    ? <button type="button" aria-pressed={!!active} onClick={onClick} className={cls}>{inner}</button> /* ui-ok: the tile itself is the filter */
    : <div className={cls}>{inner}</div>;
}
