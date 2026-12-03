'use client';

// 8.2a (3 Dec 2026): shown inside Edit Job under the Blue / Red boxes.
// The boxes are the bill; this line is the cash already received on this order.
// Numbers come from the same FIFO record as the Orders row (useOrderReceivables),
// so the two can never disagree. Admin and finance only — the caller checks that.

import { Button } from '@/components/ui/Button';
import type { OrderRec } from '@/lib/order-receivables';

const inr = (n: number) =>
    new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);

export default function OrderCashLine({ o, loading, onMoneyIn }: {
    o?: OrderRec;
    loading: boolean;
    onMoneyIn: () => void;
}) {
    // A failed or unfinished reading shows a dash, never a calm ₹0.
    const ready = !loading && !!o;
    const rows = [
        { key: 'blue', name: 'Blue', tone: 'text-primary', total: o?.blueTotal || 0, paid: o?.bluePaid || 0, due: o?.blueDue || 0 },
        { key: 'red', name: 'Red', tone: 'text-destructive', total: o?.redTotal || 0, paid: o?.redPaid || 0, due: o?.redDue || 0 },
    ].filter(r => !ready || r.total > 0 || r.paid > 0);

    return (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border bg-card px-3 py-2">
            <div className="space-y-1 text-sm">
                {rows.map(r => (
                    <p key={r.key} className="tabular-nums">
                        <span className={`font-medium ${r.tone}`}>{r.name}</span>
                        <span className="text-muted-foreground"> received </span>
                        <span className="text-foreground">{ready ? inr(r.paid) : '—'}</span>
                        <span className="text-muted-foreground"> · due </span>
                        <span className="text-foreground">{ready ? inr(r.due) : '—'}</span>
                    </p>
                ))}
                <p className="text-xs text-muted-foreground">Received money is recorded with Money In, not in these boxes.</p>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={onMoneyIn}>
                Money In
            </Button>
        </div>
    );
}
