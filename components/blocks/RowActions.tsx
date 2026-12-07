// Row actions (D.9 / D.10.1): at most ONE visible button (the usual next step) + a ⋯ menu for the rest.
// Delete goes last in the menu, in red, and the caller must confirm it in a Dialog.
'use client';
import { MoreHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import type { MoreItem } from './PageHeader';

export function RowActions({ main, items, label }: {
  main?: { label: string; onClick: () => void; icon?: React.ReactNode };
  items: MoreItem[];
  /** Read out for the ⋯ button, e.g. the order number */
  label: string;
}) {
  const normal = items.filter(i => !i.danger);
  const danger = items.filter(i => i.danger);
  return (
    <div className="flex items-center justify-end gap-1.5" onClick={e => e.stopPropagation()}>
      {main && (
        <Button size="sm" variant="outline" onClick={main.onClick}>{main.icon}{main.label}</Button>
      )}
      {items.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`More actions for ${label}`}><MoreHorizontal /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            {normal.map(i => /* bounded: a few row actions */ <DropdownMenuItem key={i.label} onSelect={i.onSelect}>{i.icon}{i.label}</DropdownMenuItem>)}
            {danger.length > 0 && normal.length > 0 && <DropdownMenuSeparator />}
            {danger.map(i => /* bounded: usually one */ <DropdownMenuItem key={i.label} onSelect={i.onSelect} className="text-destructive focus:text-destructive">{i.icon}{i.label}</DropdownMenuItem>)}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}
