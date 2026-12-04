'use client';

/**
 * My parts (4 Dec 2026). The parts of jobs given to this designer, in two groups:
 *  - Active: his turn now. "Done" hands the job to the next part's designer.
 *  - Coming up: his part waits for an earlier one. Shown from day one with its
 *    dates, so he can keep time free.
 *  - Parts set to run at the same time (e.g. three logo options) show the other
 *    designers on them and whether they are done, so they can see and help each other.
 * A failed reading shows an error, never an empty "nothing to do".
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Clock, Layers, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { toast } from '@/lib/toast';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { ScrollList } from '@/components/ui/ScrollList';

interface PartRow {
    id: string;
    job_id: string;
    title: string;
    status: 'pending' | 'in_progress' | 'done';
    start_date: string | null;
    due_date: string | null;
    sort_order: number;
    job: { id: string; job_number: string | null; project_name: string | null; client: { name: string | null; company: string | null } | null } | null;
}
interface Sibling { id: string; job_id: string; title: string; status: string; sort_order: number; with_prev: boolean; assigned_to: string | null; assignee: { full_name: string | null } | null }

const fmt = (d: string | null) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '—');

export default function MyPartsPanel({ userId, onCount }: { userId: string; onCount?: (n: number | null) => void }) {
    const [parts, setParts] = useState<PartRow[]>([]);
    const [siblings, setSiblings] = useState<Sibling[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState<string | null>(null);
    const countRef = useRef(onCount);
    countRef.current = onCount;

    const load = useCallback(async () => {
        setError(null);
        const { data, error: e } = await supabase
            .from('job_subtasks')
            .select('id, job_id, title, status, start_date, due_date, sort_order, job:jobs!job_id(id, job_number, project_name, client:clients!client_id(name, company))')
            .eq('assigned_to', userId)
            .neq('status', 'done')
            .order('start_date', { ascending: true, nullsFirst: false });
        if (e) { setError(e.message); setLoading(false); countRef.current?.(null); return; }
        const rows = (data || []) as unknown as PartRow[];
        setParts(rows);
        countRef.current?.(rows.length);
        const jobIds = Array.from(new Set(rows.map(r => r.job_id)));
        if (jobIds.length) {
            const { data: sib, error: e2 } = await supabase
                .from('job_subtasks')
                .select('id, job_id, title, status, sort_order, with_prev, assigned_to, assignee:profiles!assigned_to(full_name)')
                .in('job_id', jobIds)
                .order('sort_order', { ascending: true })
                .order('created_at', { ascending: true });
            if (!e2) setSiblings((sib || []) as unknown as Sibling[]);
        }
        setLoading(false);
    }, [userId]);

    useEffect(() => { load(); }, [load]);

    const markDone = async (p: PartRow) => {
        setBusy(p.id);
        const { error: e } = await supabase.from('job_subtasks').update({ status: 'done' }).eq('id', p.id);
        setBusy(null);
        if (e) { toast.error('Could not mark done: ' + e.message); return; }
        const othersOpen = teammates(p).some(s => s.status !== 'done');
        toast.success(othersOpen
            ? `"${p.title}" done. The next part starts when the others working at the same time are done.`
            : `"${p.title}" done. The next part is now active.`);
        load();
    };

    const who = (s: Sibling) => `${s.title}${s.assignee?.full_name ? ` (${s.assignee.full_name})` : ''}`;
    /** Group number of each part: a new group starts at every part not ticked "with the part above". */
    const groupOf = (jobId: string) => {
        const map = new Map<string, number>();
        let g = 0;
        siblings.filter(s => s.job_id === jobId).forEach((s, i) => { if (i === 0 || !s.with_prev) g++; map.set(s.id, g); });
        return map;
    };
    /** The other parts running at the same time as this one. */
    const teammates = (p: PartRow) => {
        const g = groupOf(p.job_id);
        return siblings.filter(s => s.job_id === p.job_id && s.id !== p.id && g.get(s.id) === g.get(p.id));
    };
    /** The unfinished parts of the group right before this one: who the designer is waiting for. */
    const waitingFor = (p: PartRow) => {
        const g = groupOf(p.job_id);
        const mine = g.get(p.id) ?? 0;
        const before = siblings.filter(s => s.job_id === p.job_id && (g.get(s.id) ?? 0) < mine && s.status !== 'done');
        const lastGroup = Math.max(0, ...before.map(s => g.get(s.id) ?? 0));
        const list = before.filter(s => g.get(s.id) === lastGroup).map(who);
        return list.length ? list.join(', ') : null;
    };
    /** This part's place in the job's order, e.g. "Part 3 of 3". */
    const position = (p: PartRow) => {
        const all = siblings.filter(s => s.job_id === p.job_id);
        const at = all.filter(s => s.sort_order < p.sort_order).length + 1;
        return all.length ? `Part ${at} of ${all.length}` : '';
    };

    const active = parts.filter(p => p.status === 'in_progress');
    const coming = parts.filter(p => p.status === 'pending');

    if (loading) return <div className="flex justify-center py-4"><Loader2 className="animate-spin text-muted-foreground" size={18} /></div>;
    if (error) return <p className="rounded-lg border p-4 text-sm text-destructive">Your parts could not be read: {error}</p>;
    if (parts.length === 0) return null;

    const Row = ({ p, isActive }: { p: PartRow; isActive: boolean }) => {
        const wait = !isActive ? waitingFor(p) : null;
        const team = teammates(p);
        const late = isActive && p.due_date && p.due_date < new Date().toISOString().split('T')[0];
        return (
            <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-card px-4 py-2 sm:flex-nowrap sm:gap-4">
                <div className="min-w-0 basis-full sm:flex-1 sm:basis-auto">
                    <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-medium text-foreground">{p.title}</p>
                        <Badge variant={isActive ? 'default' : 'outline'}>{isActive ? 'Active' : 'Coming up'}</Badge>
                    </div>
                    <Link href={`/admin/jobs/${p.job_id}`} className="block truncate text-xs text-muted-foreground hover:text-foreground">
                        #{p.job?.job_number || '—'} · {p.job?.project_name || '—'} · {p.job?.client?.company || p.job?.client?.name || '—'} · {position(p)}
                    </Link>
                    {wait && <p className="text-xs text-muted-foreground">Starts after: {wait}</p>}
                    {team.length > 0 && (
                        <p className="text-xs text-muted-foreground">
                            Same time: {team.map(s => `${who(s)} – ${s.status === 'done' ? 'Done' : 'Working'}`).join(' · ')}
                        </p>
                    )}
                </div>
                <div className="mr-auto shrink-0 text-xs sm:mr-0 sm:text-right">
                    <p className="text-muted-foreground">Start {fmt(p.start_date)}</p>
                    <p className={late ? 'font-semibold text-destructive' : 'text-muted-foreground'}>Due {fmt(p.due_date)}</p>
                </div>
                {isActive && (
                    <Button type="button" size="sm" variant="outline" disabled={busy === p.id} onClick={() => markDone(p)}>
                        <CheckCircle2 size={14} /> Done
                    </Button>
                )}
            </div>
        );
    };

    return (
        <div className="space-y-4 rounded-lg border p-4">
            <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
                <Layers size={16} /> My parts
            </h2>
            {active.length > 0 && (
                <div className="space-y-2">
                    <p className="text-xs font-semibold text-foreground">Active now ({active.length})</p>
                    <ScrollList size="md" className="space-y-2">
                        {active.map(p => <Row key={p.id} p={p} isActive />)}
                    </ScrollList>
                </div>
            )}
            {coming.length > 0 && (
                <div className="space-y-2">
                    <p className="flex items-center gap-1 text-xs font-semibold text-muted-foreground"><Clock size={12} /> Coming up ({coming.length}) — keep time free</p>
                    <ScrollList size="md" className="space-y-2">
                        {coming.map(p => <Row key={p.id} p={p} isActive={false} />)}
                    </ScrollList>
                </div>
            )}
        </div>
    );
}
