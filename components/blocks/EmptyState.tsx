// Empty and loading states (D.10.1). Loading never looks like "nothing" or "all good"; a failure says so.
import { Loader2, Inbox, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/Button';

export function LoadingState({ text = 'Loading…' }: { text?: string }) {
  return <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />{text}</div>;
}

export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 py-10 text-center">
      <Inbox className="h-6 w-6 text-muted-foreground" />
      <p className="text-sm font-medium text-foreground">{title}</p>
      {hint && <p className="max-w-sm text-xs text-muted-foreground">{hint}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-md border border-destructive/40 px-3 py-2 text-sm text-destructive">
      <span className="flex items-center gap-2"><AlertTriangle className="h-4 w-4" />Could not load: {message}</span>
      {onRetry && <Button variant="link" size="sm" className="h-auto p-0" onClick={onRetry}>Try again</Button>}
    </div>
  );
}
