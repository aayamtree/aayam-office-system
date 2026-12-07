// Page header (D.9 / D.10.1): title + one line under it on the left; at most TWO buttons on the right
// (one main + one outline). Anything more goes in `more` (a ⋯ menu).
'use client';
import { MoreHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';

export type MoreItem = { label: string; onSelect: () => void; icon?: React.ReactNode; danger?: boolean };

export function PageHeader({ title, subtitle, main, second, more }: {
  title: string;
  subtitle?: React.ReactNode;
  /** The ONE blue button: <Button>…</Button> */
  main?: React.ReactNode;
  /** One outline button: <Button variant="outline">…</Button> */
  second?: React.ReactNode;
  more?: MoreItem[];
}) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold text-foreground">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {(main || second || (more && more.length > 0)) && (
        <div className="flex items-center gap-2">
          {more && more.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="More actions"><MoreHorizontal /></Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {more.map(m => /* bounded: a few page actions */ (
                  <DropdownMenuItem key={m.label} onSelect={m.onSelect} className={m.danger ? 'text-destructive focus:text-destructive' : undefined}>
                    {m.icon}{m.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {second}
          {main}
        </div>
      )}
    </div>
  );
}
