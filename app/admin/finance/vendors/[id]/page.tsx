'use client';

import { useEffect, useState, useCallback, useMemo } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Loader2, Phone, Mail, MapPin, Hash, Clock } from 'lucide-react';
import { supabase } from '@/lib/supabase';

type Tab = 'statement' | 'bills' | 'payments' | 'cmyk';

export default function VendorDetailPage() {
  const params = useParams();
  const vendorId = params?.id as string;

  const [loading, setLoading] = useState(true);
  const [vendor, setVendor] = useState<any>(null);
  const [bills, setBills] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [tab, setTab] = useState<Tab>('statement');
  // CMYK counter expenses naming this vendor (read-only; they are paid from CMYK's own accounts, so they are not in the payable above).
  const [cmyk, setCmyk] = useState<{ rows: any[]; paid: Record<string, number>; failed: boolean }>({ rows: [], paid: {}, failed: false });

  const today = new Date().toISOString().split('T')[0];
  const fmt = (n: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n || 0);
  const fmtDate = (d?: string | null) => d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' }) : '—';

  const load = useCallback(async () => {
    if (!vendorId) return;
    setLoading(true);
    try {
      const [{ data: v }, { data: bl }, { data: pm }] = await Promise.all([
        supabase.from('vendors').select('*').eq('id', vendorId).single(),
        supabase.from('purchase_bills').select('id, bill_number, bill_date, due_date, total_amount, amount_paid, payment_status').eq('vendor_id', vendorId).order('bill_date', { ascending: false }),
        supabase.from('vendor_payments').select('id, payment_number, payment_date, amount, payment_mode, reference_number, purchase_bill_id').eq('vendor_id', vendorId).order('payment_date', { ascending: false }),
      ]);
      setVendor(v);
      setBills(bl || []);
      setPayments(pm || []);
      try {
        const { data: ce, error: ceErr } = await supabase.from('cmyk_expenses')
          .select('id, expense_date, category, description, amount, is_credit, due_date').eq('vendor_id', vendorId).order('expense_date', { ascending: false });
        if (ceErr) throw ceErr;
        const paid: Record<string, number> = {};
        const ids = (ce || []).map((r: any) => r.id);
        if (ids.length > 0) {
          const { data: cp, error: cpErr } = await supabase.from('cmyk_expense_payments').select('expense_id, amount').in('expense_id', ids);
          if (cpErr) throw cpErr;
          (cp || []).forEach((r: any) => { paid[r.expense_id] = (paid[r.expense_id] || 0) + Number(r.amount || 0); });
        }
        setCmyk({ rows: ce || [], paid, failed: false });
      } catch {
        setCmyk({ rows: [], paid: {}, failed: true });
      }
    } finally {
      setLoading(false);
    }
  }, [vendorId]);

  useEffect(() => { load(); }, [load]);

  const totalBilled = bills.reduce((s, b) => s + Number(b.total_amount || 0), 0);
  const totalPaid = payments.reduce((s, p) => s + Number(p.amount || 0), 0);
  const openingBalance = Number(vendor?.opening_balance || 0);
  const outstanding = bills.reduce((s, b) => s + Math.max(0, Number(b.total_amount || 0) - Number(b.amount_paid || 0)), 0) + openingBalance;

  const effStatus = (b: any): string => {
    const bal = Number(b.total_amount || 0) - Number(b.amount_paid || 0);
    if (b.payment_status === 'paid' || bal <= 0) return 'paid';
    if (b.due_date && b.due_date < today) return 'overdue';
    if (Number(b.amount_paid || 0) > 0) return 'partial';
    return 'pending';
  };
  const statusChip = (b: any) => {
    const s = effStatus(b);
    const cls: Record<string, string> = {
      paid: 'bg-success/10 text-success border-success/30',
      overdue: 'bg-destructive/10 text-destructive border-destructive/30',
      partial: 'bg-warning/10 text-warning border-warning/30',
      pending: 'bg-muted text-muted-foreground border-border',
    };
    const label = s === 'paid' ? 'Paid' : s === 'overdue' ? 'Overdue' : s === 'partial' ? 'Partially Paid' : 'Unpaid';
    return <span className={`px-2 py-0.5 text-xs rounded-md border whitespace-nowrap ${cls[s]}`}>{label}</span>;
  };

  // Running statement: bills increase what we owe; payments reduce it
  const statement = useMemo(() => {
    const rows: { date: string; type: string; ref: string; debit: number; credit: number }[] = [];
    if (openingBalance !== 0) {
      rows.push({ date: vendor?.opening_balance_date || '', type: 'Opening Balance', ref: '', debit: openingBalance > 0 ? openingBalance : 0, credit: openingBalance < 0 ? -openingBalance : 0 });
    }
    bills.forEach(b => rows.push({ date: b.bill_date, type: 'Bill', ref: b.bill_number, debit: Number(b.total_amount || 0), credit: 0 }));
    payments.forEach(p => rows.push({ date: p.payment_date, type: 'Payment', ref: p.payment_number || p.reference_number || '', debit: 0, credit: Number(p.amount || 0) }));
    rows.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    let bal = 0;
    return rows.map(r => { bal += r.debit - r.credit; return { ...r, balance: bal }; });
  }, [bills, payments, openingBalance, vendor]);

  if (loading) return <div className="p-12 text-center text-muted-foreground"><Loader2 className="w-5 h-5 animate-spin inline" /> Loading…</div>;
  if (!vendor) return <div className="p-12 text-center text-muted-foreground">Vendor not found. <Link href="/admin/finance/vendors" className="text-primary underline">Back to vendors</Link></div>;

  const TabBtn = ({ id, label }: { id: Tab; label: string }) => (
    <button onClick={() => setTab(id)} className={`whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium ${tab === id ? 'bg-accent text-primary' : 'text-muted-foreground hover:bg-muted'}`}>{label}</button> /* ui-ok: tab */
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Link href="/admin/finance/vendors" className="p-2 hover:bg-muted rounded-md"><ArrowLeft className="w-5 h-5" /></Link>
        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-accent text-base font-semibold text-primary">
          {(vendor.company || vendor.name)?.charAt(0)?.toUpperCase()}
        </div>
        <div>
          <h1 className="text-lg md:text-page-title text-foreground">{vendor.company || vendor.name}</h1>
          {vendor.company && <p className="text-sm text-muted-foreground">{vendor.name}</p>}
        </div>
      </div>

      <div className="bg-card rounded-md border border-border p-4 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
        {vendor.phone && <span className="flex items-center gap-1.5"><Phone className="w-4 h-4 text-muted-foreground" />{vendor.phone}</span>}
        {vendor.email && <span className="flex items-center gap-1.5"><Mail className="w-4 h-4 text-muted-foreground" />{vendor.email}</span>}
        {vendor.gstin && <span className="flex items-center gap-1.5"><Hash className="w-4 h-4 text-muted-foreground" />GSTIN: {vendor.gstin}</span>}
        {(vendor.address || vendor.city) && <span className="flex items-center gap-1.5"><MapPin className="w-4 h-4 text-muted-foreground" />{[vendor.address, vendor.city, vendor.state].filter(Boolean).join(', ')}</span>}
        {vendor.payment_terms != null && vendor.payment_terms !== '' && <span className="flex items-center gap-1.5"><Clock className="w-4 h-4 text-muted-foreground" />Terms: Net {vendor.payment_terms}</span>}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div className={`rounded-md p-4 border ${outstanding > 0 ? 'bg-destructive/10 border-destructive/30' : 'bg-success/10 border-success/30'}`}>
          <p className={`text-xs font-semibold ${outstanding > 0 ? 'text-destructive' : 'text-success'}`}>Outstanding Payable</p>
          <p className={`text-xl font-semibold mt-1 ${outstanding > 0 ? 'text-destructive' : 'text-success'}`}>{fmt(outstanding)}</p>
        </div>
        <div className="rounded-md p-4 border border-border bg-card">
          <p className="text-xs font-semibold text-muted-foreground">Total Billed</p>
          <p className="text-xl font-semibold mt-1 text-foreground">{fmt(totalBilled)}</p>
        </div>
        <div className="rounded-md p-4 border border-border bg-card">
          <p className="text-xs font-semibold text-muted-foreground">Total Paid</p>
          <p className="text-xl font-semibold mt-1 text-foreground">{fmt(totalPaid)}</p>
        </div>
      </div>

      <div className="flex gap-2">
        <TabBtn id="statement" label="Statement" />
        <TabBtn id="bills" label={`Bills (${bills.length})`} />
        <TabBtn id="payments" label={`Payments Made (${payments.length})`} />
        {(cmyk.failed || cmyk.rows.length > 0) && <TabBtn id="cmyk" label={cmyk.failed ? 'CMYK expenses (—)' : `CMYK expenses (${cmyk.rows.length})`} />}
      </div>

      {tab === 'statement' && (
        <div className="bg-card rounded-md border border-border overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted">
              <tr>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Date</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Type</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Ref</th>
                <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground">Billed</th>
                <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground">Paid</th>
                <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground">Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {statement.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">No transactions yet.</td></tr>
              ) : statement.map((r, idx) => (
                <tr key={idx} className="hover:bg-muted">
                  <td className="px-4 py-2.5 text-muted-foreground">{fmtDate(r.date)}</td>
                  <td className="px-4 py-2.5 text-foreground">{r.type}</td>
                  <td className="px-4 py-2.5 text-muted-foreground">{r.ref}</td>
                  <td className="px-4 py-2.5 text-right">{r.debit ? fmt(r.debit) : ''}</td>
                  <td className="px-4 py-2.5 text-right text-success">{r.credit ? fmt(r.credit) : ''}</td>
                  <td className="px-4 py-2.5 text-right font-semibold text-foreground">{fmt(r.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'bills' && (
        <div className="bg-card rounded-md border border-border overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted">
              <tr>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Bill</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Date</th>
                <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground">Amount</th>
                <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground">Balance</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {bills.length === 0 ? (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">No bills yet.</td></tr>
              ) : bills.map(b => (
                <tr key={b.id} className="hover:bg-muted">
                  <td className="px-4 py-2.5 font-medium text-foreground">{b.bill_number}</td>
                  <td className="px-4 py-2.5 text-muted-foreground">{fmtDate(b.bill_date)}</td>
                  <td className="px-4 py-2.5 text-right">{fmt(Number(b.total_amount || 0))}</td>
                  <td className="px-4 py-2.5 text-right font-semibold">{fmt(Math.max(0, Number(b.total_amount || 0) - Number(b.amount_paid || 0)))}</td>
                  <td className="px-4 py-2.5">{statusChip(b)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'payments' && (
        <div className="bg-card rounded-md border border-border overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted">
              <tr>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Payment</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Date</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Mode</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Reference</th>
                <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {payments.length === 0 ? (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">No payments yet.</td></tr>
              ) : payments.map(p => (
                <tr key={p.id} className="hover:bg-muted">
                  <td className="px-4 py-2.5 font-medium text-foreground">{p.payment_number || '—'}</td>
                  <td className="px-4 py-2.5 text-muted-foreground">{fmtDate(p.payment_date)}</td>
                  <td className="px-4 py-2.5 text-muted-foreground capitalize">{(p.payment_mode || '').replace('_', ' ')}</td>
                  <td className="px-4 py-2.5 text-muted-foreground">{p.reference_number || '—'}</td>
                  <td className="px-4 py-2.5 text-right font-semibold text-foreground">{fmt(Number(p.amount || 0))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {tab === 'cmyk' && (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">Expenses from the CMYK counter that name this vendor. They are paid from the counter&apos;s own accounts, so they are not part of the Outstanding Payable above.</p>
          {cmyk.failed ? (
            <p className="rounded-md border border-destructive/40 px-3 py-2 text-sm text-destructive">Could not load the CMYK expenses for this vendor.</p>
          ) : (
            <div className="bg-card rounded-md border border-border overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted">
                  <tr>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Date</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Expense</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground">Amount</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground">Paid</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground">Still due</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {cmyk.rows.map(r => /* bounded: one vendor's CMYK expenses */ {
                    const amt = Number(r.amount || 0);
                    const paid = Number(cmyk.paid[r.id] || 0);
                    const left = Math.max(0, amt - paid);
                    const overdue = r.is_credit && left > 0 && r.due_date && r.due_date < today;
                    const status = !r.is_credit ? 'Paid now' : left <= 0 ? 'Paid' : overdue ? 'Overdue' : paid > 0 ? 'Partially paid' : 'Due';
                    const cls = status === 'Overdue' ? 'bg-destructive/10 text-destructive border-destructive/30' : status === 'Due' || status === 'Partially paid' ? 'bg-warning/10 text-warning border-warning/30' : status === 'Paid' ? 'bg-success/10 text-success border-success/30' : 'bg-muted text-muted-foreground border-border';
                    return (
                      <tr key={r.id} className="hover:bg-muted">
                        <td className="px-4 py-2.5 text-muted-foreground">{fmtDate(r.expense_date)}</td>
                        <td className="px-4 py-2.5 text-foreground">{String(r.category || '').replace(/_/g, ' ').replace(/^./, (c: string) => c.toUpperCase())}{r.description ? <span className="block text-xs text-muted-foreground">{r.description}</span> : null}</td>
                        <td className="px-4 py-2.5 text-right">{fmt(amt)}</td>
                        <td className="px-4 py-2.5 text-right">{r.is_credit ? fmt(paid) : fmt(amt)}</td>
                        <td className="px-4 py-2.5 text-right font-semibold">{r.is_credit ? fmt(left) : '—'}</td>
                        <td className="px-4 py-2.5"><span className={`px-2 py-0.5 text-xs rounded-md border whitespace-nowrap ${cls}`}>{status}{r.is_credit && left > 0 && r.due_date ? `, due ${fmtDate(r.due_date)}` : ''}</span></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
