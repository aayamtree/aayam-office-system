'use client';

/**
 * Parts progress on a job card (4 Dec 2026): "Parts 1 of 4 done · 3 designers".
 * Shown only on jobs split into parts. Clicking it opens the list of parts: who does
 * each one, which run at the same time, and which are done. One query per screen
 * (usePartsSummary), not one per card.
 */
import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import { Layers } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';

export interface PartSummaryRow {
    id: string;
    job_id: string;
    title: string;
    status: 'pending' | 'in_progress' | 'done';
    sort_order: number;
    with_prev: boolean;
    assigned_to: string | null;
    start_date: string | null;
    due_date: string | null;
    assignee: { full_name: string | null } | null;
}

/** Parts of the given jobs, grouped by job id. `error` is set when they could not be read. */
export function usePartsSummary(jobIds: string[]) {
    const key = useMemo(() => Array.from(new Set(jobIds)).sort().join(','), [jobIds]);
    const [byJob, setByJob] = useState<Record<string, PartSummaryRow[]>>({});
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        const ids = key ? key.split(',') : [];
        if (!ids.length) { setByJob({}); return; }
        let cancelled = false;
        (async () => {
            const { data, error: e } = await supabase
                .from('job_subtasks')
                .select('id, job_id, title, status, sort_order, with_prev, assigned_to, start_date, due_date, assignee:profiles!assigned_to(full_name)')
                .in('job_id', ids)
                .order('sort_order', { ascending: true })
                .order('created_at', { ascending: true });
            if (cancelled) return;
            if (e) { setError(e.message); return; }
            setError(null);
            const map: Record<string, PartSummaryRow[]> = {};
            ((data || []) as unknown as PartSummaryRow[]).forEach(p => { (map[p.job_id] ||= []).push(p); });
            setByJob(map);
        })();
        return () => { cancelled = true; };
    }, [key]);

    return { byJob, error };
}

const STATUS: Record<PartSummaryRow['status'], string> = { pending: 'Coming up', in_progress: 'Active', done: 'Done' };
const fmt = (d: string | null) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '—');

export default function PartsProgress({ parts, jobLabel }: { parts?: PartSummaryRow[]; jobLabel?: string }) {
    const [open, setOpen] = useState(false);
    if (!parts || parts.length === 0) return null;

    const done = parts.filter(p => p.status === 'done').length;
    const designers = new Set(parts.map(p => p.assigned_to).filter(Boolean)).size;
    const openList = (e: MouseEvent) => { e.preventDefault(); e.stopPropagation(); setOpen(true); };

    return (
        <>
            <Button type="button" variant="ghost" size="sm" className="h-auto gap-1 px-0 py-0 text-xs font-normal text-muted-foreground hover:bg-transparent hover:text-foreground"
                onClick={openList}>
                <Layers size={12} /> Parts {done} of {parts.length} done · {designers} designer{designers === 1 ? '' : 's'}
            </Button>
            <Sheet open={open} onOpenChange={setOpen}>
                <SheetContent className="flex w-full flex-col gap-4 sm:max-w-md" onClick={e => e.stopPropagation()}>
                    <SheetHeader>
                        <SheetTitle>Parts</SheetTitle>
                        <SheetDescription>{jobLabel ? `${jobLabel} · ` : ''}{done} of {parts.length} done</SheetDescription>
                    </SheetHeader>
                    <div className="space-y-2 overflow-y-auto">
                        {parts.map((p, i) => /* bounded: the parts of one job, added by hand */ (
                            <div key={p.id} className="flex items-center gap-4 rounded-md border border-border p-4">
                                <span className="w-5 shrink-0 text-xs font-semibold text-muted-foreground">{i + 1}.</span>
                                <div className="min-w-0 flex-1">
                                    <p className="truncate text-sm font-medium text-foreground">{p.title}</p>
                                    <p className="truncate text-xs text-muted-foreground">
                                        {p.assignee?.full_name || 'No designer'} · {fmt(p.start_date)} – {fmt(p.due_date)}
                                    </p>
                                    {i > 0 && p.with_prev && <p className="text-xs text-muted-foreground">Same time as the part above</p>}
                                </div>
                                <Badge variant={p.status === 'in_progress' ? 'default' : 'outline'}>{STATUS[p.status]}</Badge>
                            </div>
                        ))}
                    </div>
                </SheetContent>
            </Sheet>
        </>
    );
}
