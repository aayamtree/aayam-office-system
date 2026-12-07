// Money figure (D.10.1) — ₹ with Indian commas. Unknown or failed = a dash (—), never a calm ₹0.
import { cn } from '@/lib/utils';

export function formatInr(value: number | null | undefined, opts: { decimals?: boolean } = {}): string {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  const n = Number(value);
  return (n < 0 ? '−₹' : '₹') + Math.abs(n).toLocaleString('en-IN', { maximumFractionDigits: opts.decimals ? 2 : 0 });
}

type Tone = 'plain' | 'good' | 'warning' | 'bad' | 'muted';
const TONE: Record<Tone, string> = {
  plain: 'text-foreground',
  good: 'text-success',
  warning: 'text-warning',
  bad: 'text-destructive',
  muted: 'text-muted-foreground',
};

/** A money amount. tone = what the number MEANS (good / warning / bad), never decoration. */
export function Money({ value, tone = 'plain', decimals, className }: { value: number | null | undefined; tone?: Tone; decimals?: boolean; className?: string }) {
  return <span className={cn('tabular-nums', TONE[tone], className)}>{formatInr(value, { decimals })}</span>;
}
