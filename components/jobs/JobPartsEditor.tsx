'use client';

/**
 * Job parts (4 Dec 2026). One job split into parts done in order, each by its own
 * designer — e.g. Logo → Brochure → Social. Stored in `job_subtasks`
 * (pending = coming up, in_progress = active, done). The database keeps the order:
 * only the first unfinished part is active, and when the last part is done the job
 * moves from Designing to Approval. Everyone on a part sees it from day one.
 * A part ticked "Starts with the part above" runs at the same time as that part
 * (e.g. three logo options by three designers); the next part waits for all of them.
 */
import { ArrowDown, ArrowUp, Layers, Plus, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { NativeSelect } from '@/components/ui/native-select';

export type PartStatus = 'pending' | 'in_progress' | 'done';

export interface JobPartDraft {
    key: string;            // local key for React
    id?: string;            // database id once saved
    title: string;
    assigned_to: string;
    start_date: string;
    due_date: string;
    status: PartStatus;
    with_prev: boolean;     // starts at the same time as the part above
}

export const PART_STATUS_LABEL: Record<PartStatus, string> = {
    pending: 'Coming up',
    in_progress: 'Active',
    done: 'Done',
};

let seq = 0;
export const newPart = (): JobPartDraft => ({
    key: `new-${Date.now()}-${seq++}`, title: '', assigned_to: '', start_date: '', due_date: '', status: 'pending', with_prev: false,
});

/** Load the saved parts of a job, in order. */
export async function loadJobParts(jobId: string): Promise<JobPartDraft[]> {
    const { data, error } = await supabase
        .from('job_subtasks')
        .select('id, title, assigned_to, start_date, due_date, status, sort_order, with_prev')
        .eq('job_id', jobId)
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: true });
    if (error) throw new Error(error.message);
    return (data || []).map((p: any) => ({
        key: p.id, id: p.id, title: p.title || '', assigned_to: p.assigned_to || '',
        start_date: p.start_date || '', due_date: p.due_date || '',
        status: (['pending', 'in_progress', 'done'].includes(p.status) ? p.status : 'pending') as PartStatus,
        with_prev: !!p.with_prev,
    }));
}

/**
 * Write the parts of a job: update kept ones, add new ones, remove deleted ones.
 * `removedIds` are parts the user took out of the list.
 */
export async function saveJobParts(jobId: string, parts: JobPartDraft[], removedIds: string[], userId?: string | null) {
    const rows = parts.filter(p => p.title.trim());
    if (removedIds.length) {
        const { error } = await supabase.from('job_subtasks').delete().in('id', removedIds);
        if (error) throw new Error('Could not remove a part: ' + error.message);
    }
    for (let i = 0; i < rows.length; i++) {
        const p = rows[i];
        const fields = {
            title: p.title.trim(),
            assigned_to: p.assigned_to || null,
            start_date: p.start_date || null,
            due_date: p.due_date || null,
            sort_order: i,
            with_prev: i > 0 && p.with_prev,
        };
        const { error } = p.id
            ? await supabase.from('job_subtasks').update(fields).eq('id', p.id)
            : await supabase.from('job_subtasks').insert({ ...fields, job_id: jobId, status: 'pending', created_by: userId || null });
        if (error) throw new Error(`Could not save part "${fields.title}": ` + error.message);
    }
}

interface Props {
    parts: JobPartDraft[];
    onChange: (parts: JobPartDraft[]) => void;
    onRemove: (part: JobPartDraft) => void;
    designers: { id: string; name?: string; full_name?: string }[];
}

export default function JobPartsEditor({ parts, onChange, onRemove, designers }: Props) {
    const setPart = (key: string, patch: Partial<JobPartDraft>) =>
        onChange(parts.map(p => (p.key === key ? { ...p, ...patch } : p)));
    const move = (i: number, dir: -1 | 1) => {
        const j = i + dir;
        if (j < 0 || j >= parts.length) return;
        const next = [...parts];
        [next[i], next[j]] = [next[j], next[i]];
        onChange(next);
    };

    return (
        <div className="space-y-4 rounded-lg border p-4">
            <div className="flex items-start justify-between gap-4">
                <div>
                    <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                        <Layers size={14} /> Parts
                    </h3>
                    <p className="text-xs text-muted-foreground">
                        Split the work between designers. Parts are done in this order. Tick &ldquo;Starts with the part above&rdquo; to run parts at the same time,
                        e.g. three logo options by three designers. Everyone sees their part from today. When the last part is done, the job moves to Approval.
                    </p>
                </div>
                <Button type="button" variant="outline" size="sm" onClick={() => onChange([...parts, newPart()])}>
                    <Plus size={14} /> Add part
                </Button>
            </div>

            {parts.length > 0 && (
                <div className="space-y-2">
                    {parts.map((p, i) => /* bounded: the parts of one job, added by hand */ (
                        <div key={p.key} className="grid grid-cols-12 items-end gap-2 rounded-md border border-border p-2">
                            <div className="col-span-12 flex items-center gap-2 sm:col-span-6">
                                <span className="w-5 shrink-0 text-xs font-semibold text-muted-foreground">{i + 1}.</span>
                                <div className="flex-1">
                                    <label className="mb-1 block text-xs font-medium text-muted-foreground">Part</label>
                                    <Input value={p.title} placeholder="e.g. Logo" disabled={p.status === 'done'}
                                        onChange={e => setPart(p.key, { title: e.target.value })} />
                                </div>
                            </div>
                            <div className="col-span-12 sm:col-span-6">
                                <label className="mb-1 block text-xs font-medium text-muted-foreground">Designer</label>
                                <NativeSelect value={p.assigned_to} disabled={p.status === 'done'}
                                    onChange={e => setPart(p.key, { assigned_to: e.target.value })}>
                                    <option value="">Choose designer</option>
                                    {designers.map(d => <option key={d.id} value={d.id}>{d.name || d.full_name}</option>)}
                                </NativeSelect>
                            </div>
                            <div className="col-span-6 sm:col-span-4">
                                <label className="mb-1 block text-xs font-medium text-muted-foreground">Start</label>
                                <Input type="date" value={p.start_date} disabled={p.status === 'done'}
                                    onChange={e => setPart(p.key, { start_date: e.target.value })} />
                            </div>
                            <div className="col-span-6 sm:col-span-4">
                                <label className="mb-1 block text-xs font-medium text-muted-foreground">Due</label>
                                <Input type="date" value={p.due_date} disabled={p.status === 'done'}
                                    onChange={e => setPart(p.key, { due_date: e.target.value })} />
                            </div>
                            {i > 0 && (
                                <label className="col-span-12 flex items-center gap-2 text-xs text-muted-foreground">
                                    <Checkbox checked={p.with_prev} disabled={p.status === 'done'}
                                        onCheckedChange={v => setPart(p.key, { with_prev: v === true })} />
                                    Starts with the part above (same time)
                                </label>
                            )}
                            <div className="col-span-12 flex items-center justify-end gap-1 sm:col-span-4">
                                {p.id && (
                                    <Badge variant={p.status === 'in_progress' ? 'default' : 'outline'} className="mr-auto">
                                        {PART_STATUS_LABEL[p.status]}
                                    </Badge>
                                )}
                                <Button type="button" variant="ghost" size="icon" aria-label="Move up" disabled={i === 0 || p.status === 'done' || parts[i - 1]?.status === 'done'} onClick={() => move(i, -1)}>
                                    <ArrowUp size={16} />
                                </Button>
                                <Button type="button" variant="ghost" size="icon" aria-label="Move down" disabled={i === parts.length - 1 || p.status === 'done'} onClick={() => move(i, 1)}>
                                    <ArrowDown size={16} />
                                </Button>
                                <Button type="button" variant="ghost" size="icon" aria-label="Remove part" disabled={p.status === 'done'} onClick={() => onRemove(p)}>
                                    <X size={16} />
                                </Button>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
