// Status badge (D.10.1). Tone = meaning: neutral (most stages), info, good, warning, bad. No other colours.
import { cn } from '@/lib/utils';

export type BadgeTone = 'neutral' | 'info' | 'good' | 'warning' | 'bad';
const TONE: Record<BadgeTone, string> = {
  neutral: 'border-border bg-muted text-foreground',
  info: 'border-primary/30 bg-accent text-primary',
  good: 'border-success/30 bg-success/10 text-success',
  warning: 'border-warning/30 bg-warning/10 text-warning',
  bad: 'border-destructive/30 bg-destructive/10 text-destructive',
};

export function StatusBadge({ tone = 'neutral', children, className }: { tone?: BadgeTone; children: React.ReactNode; className?: string }) {
  return <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium', TONE[tone], className)}>{children}</span>;
}
