'use client';

// CMYK · Expenses (rebuilt 25 Nov 2026 to the design guide).
// 7 Dec 2026: an expense can name a vendor and be paid now or later (on credit, with a due date and part payments).
// Old page: backups/CMYK_VENDORS_before_2026-12-07.

import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { useCMYKExpenses, useCMYKExpensePayments, useCMYKAccounts, useCMYKExpenseCategories, useVendors, useSupabaseQuery } from '@/lib/hooks';
import { useAuth } from '@/lib/auth-context';
import { useConfirm } from '@/components/ConfirmModal';
import { toast } from '@/lib/toast';
import { PageHeader, StatTile, StatusBadge, RowActions, LoadingState, EmptyState, Money, formatInr } from '@/components/blocks';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { ScrollList } from '@/components/ui/ScrollList';
import { Dialog, DialogContent } from '@/components/ui/dialog';

const DEFAULT_CATEGORIES = [
  { value: 'transportation', label: 'Transportation' }, { value: 'electricity', label: 'Electricity' },
  { value: 'maintenance', label: 'Maintenance' }, { value: 'consumables', label: 'Consumables' },
  { value: 'labor', label: 'Labour' }, { value: 'other', label: 'Other' },
] as { value: string; label: string; id?: string; is_system?: boolean }[];

const pad = (n: number) => String(n).padStart(2, '0');
// Local date (not UTC), so late-night entries in India do not land on yesterday.
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
// Add days in UTC, or due dates come out one day early.
const addDays = (iso: string, n: number) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().split('T')[0]; };
const niceDate = (iso?: string | null) => (iso ? new Date(iso + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
const shortDate = (iso?: string | null) => (iso ? new Date(iso + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : '—');
const label = 'mb-1 block text-xs font-medium text-muted-foreground';

type FormState = {
  expense_date: string; category: string; amount: string; description: string;
  vendor_id: string; mode: 'now' | 'later'; due_date: string; cmyk_account_id: string;
};
type StatusFilter = 'all' | 'due' | 'overdue' | 'paid';

export default function CMYKExpensesPage() {
  const { profile } = useAuth();
  const { expenses, loading, createExpense, updateExpense, deleteExpense } = useCMYKExpenses();
  const { payments, loading: payLoading, refetch: refetchPayments, payExpense, removePayment } = useCMYKExpensePayments();
  const { cmykAccounts } = useCMYKAccounts();
  const { vendors, createVendor } = useVendors();
  const { data: vendorCats } = useSupabaseQuery<any>('vendor_categories', { orderBy: { column: 'name', ascending: true } });
  const askConfirm = useConfirm();
  const { categories: dbCategories, createCategory, deleteCategory } = useCMYKExpenseCategories();

  // Categories come from the database; the built-in list is only a fallback until it loads.
  const CATS = useMemo(() => {
    const rows = (dbCategories || []) as any[];
    return rows.length === 0 ? DEFAULT_CATEGORIES : rows.map(r => ({ id: r.id, value: r.value, label: r.label, is_system: r.is_system }));
  }, [dbCategories]);
  const catName = (v: string) => CATS.find(c => c.value === v)?.label || v.charAt(0).toUpperCase() + v.slice(1).replace(/_/g, ' ');

  const [showCats, setShowCats] = useState(false);
  const [newCat, setNewCat] = useState('');
  const [catBusy, setCatBusy] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [filterCategory, setFilterCategory] = useState('all');
  const [filterVendor, setFilterVendor] = useState('all');
  const [filterStatus, setFilterStatus] = useState<StatusFilter>('all');
  const [filterFrom, setFilterFrom] = useState('');
  const [filterTo, setFilterTo] = useState('');
  const blank = (): FormState => ({ expense_date: today(), category: 'transportation', amount: '', description: '', vendor_id: '', mode: 'now', due_date: '', cmyk_account_id: '' });
  const [form, setForm] = useState<FormState>(blank());
  const dueTouched = useRef(false);

  const [showVendor, setShowVendor] = useState(false);
  const [vendorForm, setVendorForm] = useState({ name: '', phone: '', gstin: '', category: '', payment_terms: '0' });
  const [vendorBusy, setVendorBusy] = useState(false);
  const [addedVendors, setAddedVendors] = useState<any[]>([]);

  const [payTarget, setPayTarget] = useState<any>(null);
  const [payForm, setPayForm] = useState({ amount: '', date: today(), account: '', note: '' });
  const [paying, setPaying] = useState(false);

  // Accounts the money can leave from. Petty cash is topped up from another account, so it is not offered here.
  const activeAccounts = useMemo(() => (cmykAccounts || []).filter((a: any) => a.is_active !== false && !a.is_petty_cash), [cmykAccounts]);
  const accountName = (id?: string | null) => (cmykAccounts || []).find((a: any) => a.id === id)?.name || null;

  // Vendors: everyone except the in-house CMYK station, grouped by their own category in the list.
  const allVendors = useMemo(() => {
    const seen = new Set<string>();
    return [...((vendors || []) as any[]), ...addedVendors].filter(v => (seen.has(v.id) ? false : (seen.add(v.id), true)));
  }, [vendors, addedVendors]);
  const pickableVendors = useMemo(
    () => allVendors.filter(v => v.is_active !== false && !v.is_cmyk_station).sort((a, b) => String(a.name).localeCompare(String(b.name))),
    [allVendors]
  );
  const vendorById = (id?: string | null) => allVendors.find(v => v.id === id);
  const vendorName = (id?: string | null) => vendorById(id)?.name || null;
  const vendorGroups = useMemo(() => {
    const g: Record<string, any[]> = {};
    pickableVendors.forEach(v => { const k = v.category || 'Other'; (g[k] = g[k] || []).push(v); });
    return Object.entries(g).sort((a, b) => a[0].localeCompare(b[0]));
  }, [pickableVendors]);

  // What has been paid against each expense. This, not the expense amount, is what leaves an account.
  const paymentsByExpense = useMemo(() => {
    const m: Record<string, any[]> = {};
    (payments || []).forEach((p: any) => { (m[p.expense_id] = m[p.expense_id] || []).push(p); });
    return m;
  }, [payments]);
  const paidOf = (id: string) => (paymentsByExpense[id] || []).reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const nowStr = today();
  // One definition of "due" and "overdue", used by the tiles, the vendor list, the filter and every row.
  const stateOf = (x: any): 'paid' | 'overdue' | 'part' | 'due' | 'now' => {
    if (!x.is_credit) return 'now';
    const left = (Number(x.amount) || 0) - paidOf(x.id);
    if (left <= 0) return 'paid';
    if (x.due_date && x.due_date < nowStr) return 'overdue';
    return paidOf(x.id) > 0 ? 'part' : 'due';
  };
  const leftOf = (x: any) => Math.max(0, (Number(x.amount) || 0) - paidOf(x.id));

  const busy = loading || payLoading;
  const credit = useMemo(() => (expenses || []).filter(x => x.is_credit), [expenses]);
  const totalDue = credit.reduce((s, x) => s + leftOf(x), 0);
  const totalOverdue = credit.filter(x => stateOf(x) === 'overdue').reduce((s, x) => s + leftOf(x), 0);
  const dueByVendor = useMemo(() => {
    const m: Record<string, { id: string; name: string; due: number; overdue: number; count: number; next: string }> = {};
    credit.forEach(x => {
      const left = leftOf(x);
      if (left <= 0) return;
      const id = x.vendor_id || 'none';
      const r = (m[id] = m[id] || { id, name: vendorName(x.vendor_id) || 'No vendor named', due: 0, overdue: 0, count: 0, next: '' });
      r.due += left; r.count += 1;
      if (stateOf(x) === 'overdue') r.overdue += left;
      if (x.due_date && (!r.next || x.due_date < r.next)) r.next = x.due_date;
    });
    return Object.values(m).sort((a, b) => (b.overdue > 0 ? 1 : 0) - (a.overdue > 0 ? 1 : 0) || (a.next || '9').localeCompare(b.next || '9'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [credit, payments, allVendors]);

  const addCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCat.trim()) return;
    setCatBusy(true);
    const res = await createCategory(newCat, 'slate');
    setCatBusy(false);
    if (res?.error) { toast.error(res.error); return; }
    toast.success('Category added'); setNewCat('');
  };
  const removeCategory = async (cat: any) => {
    const used = (expenses || []).filter(e => e.category === cat.value).length;
    if (used > 0) { toast.error(`"${cat.label}" is used by ${used} expense${used > 1 ? 's' : ''}. Change or delete those first.`); return; }
    const { confirmed } = await askConfirm({ title: `Remove "${cat.label}"?`, message: 'No expenses use this category, so nothing else changes.', variant: 'danger', confirmLabel: 'Remove category' });
    if (!confirmed) return;
    const res = await deleteCategory(cat.id);
    if (res?.error) toast.error('Could not remove: ' + res.error);
    else { toast.success('Category removed'); if (filterCategory === cat.value) setFilterCategory('all'); }
  };

  const filtered = (expenses || []).filter(e => {
    if (filterCategory !== 'all' && e.category !== filterCategory) return false;
    if (filterVendor !== 'all' && (e.vendor_id || 'none') !== filterVendor) return false;
    if (filterFrom && e.expense_date < filterFrom) return false;
    if (filterTo && e.expense_date > filterTo) return false;
    const st = stateOf(e);
    if (filterStatus === 'due') return st === 'due' || st === 'part' || st === 'overdue';
    if (filterStatus === 'overdue') return st === 'overdue';
    if (filterStatus === 'paid') return st === 'paid';
    return true;
  });
  const totalFiltered = filtered.reduce((s, e) => s + e.amount, 0);
  const byCategory = CATS.map(c => ({ ...c, total: (expenses || []).filter(e => e.category === c.value).reduce((s, e) => s + e.amount, 0) })).filter(c => c.total > 0);
  const filtering = filterCategory !== 'all' || filterVendor !== 'all' || filterStatus !== 'all' || !!filterFrom || !!filterTo;
  const vendorsUsed = useMemo(() => {
    const ids = new Set<string>();
    (expenses || []).forEach(e => { if (e.vendor_id) ids.add(e.vendor_id); });
    return allVendors.filter(v => ids.has(v.id)).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  }, [expenses, allVendors]);
  const clearFilters = () => { setFilterCategory('all'); setFilterVendor('all'); setFilterStatus('all'); setFilterFrom(''); setFilterTo(''); };

  // Changing the date, vendor or payment choice suggests a due date from the vendor's credit days, until the user types one.
  const setField = (patch: Partial<FormState>) => setForm(f => {
    const n = { ...f, ...patch };
    if (n.mode === 'later' && !dueTouched.current && ('vendor_id' in patch || 'expense_date' in patch || 'mode' in patch)) {
      n.due_date = addDays(n.expense_date, Number(vendorById(n.vendor_id)?.payment_terms) || 0);
    }
    return n;
  });

  const openAdd = () => {
    dueTouched.current = false;
    setForm({ ...blank(), cmyk_account_id: activeAccounts[0]?.id || '' });
    setEditingId(''); setShowModal(true);
  };
  const openEdit = (x: any) => {
    dueTouched.current = true;
    const firstPay = (paymentsByExpense[x.id] || [])[0];
    setForm({
      expense_date: x.expense_date, category: x.category, amount: String(x.amount), description: x.description || '',
      vendor_id: x.vendor_id || '', mode: x.is_credit ? 'later' : 'now', due_date: x.due_date || '',
      cmyk_account_id: x.is_credit ? '' : (firstPay?.cmyk_account_id || x.cmyk_account_id || ''),
    });
    setEditingId(x.id); setShowModal(true);
  };
  const editing = editingId ? (expenses || []).find(e => e.id === editingId) : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseFloat(form.amount);
    if (!amount || amount <= 0) { toast.error('Enter an amount more than zero'); return; }
    if (form.mode === 'later' && !form.vendor_id) { toast.error('Choose the vendor this is owed to'); return; }
    if (form.mode === 'later' && !form.due_date) { toast.error('Choose a due date'); return; }
    if (editing?.is_credit && amount < paidOf(editing.id)) { toast.error(`${formatInr(paidOf(editing.id))} is already paid, so the expense cannot be less than that`); return; }
    setSubmitting(true);
    try {
      const input = {
        expense_date: form.expense_date, category: form.category, amount,
        description: form.description || undefined,
        vendor_id: form.vendor_id || null,
        is_credit: form.mode === 'later',
        due_date: form.mode === 'later' ? form.due_date : null,
        cmyk_account_id: form.mode === 'now' ? (form.cmyk_account_id || null) : null, // explicit null: clearing the account must clear it
        created_by: profile?.id || null,
      };
      const res = editingId ? await updateExpense(editingId, input) : await createExpense(input);
      if (res?.error) { toast.error('Could not save the expense: ' + res.error); return; }
      await refetchPayments();
      toast.success(editingId ? 'Expense saved' : form.mode === 'later' ? 'Expense recorded. It is due to the vendor.' : 'Expense recorded');
      setShowModal(false);
    } catch { toast.error('Could not save the expense'); } finally { setSubmitting(false); }
  };

  const remove = async (x: any) => {
    const paid = paidOf(x.id);
    const { confirmed } = await askConfirm({
      title: 'Delete this expense?', message: 'The expense is removed for good.',
      consequences: [
        'The day’s and month’s CMYK expense totals change to match — anything already reported from them no longer agrees.',
        ...(paid > 0 ? [`${formatInr(paid)} of payments recorded against it are removed too, so the CMYK account balances go back up by that amount.`] : []),
        'No record is kept of the deleted entry, its amount, or who removed it.',
        'The only copy left is the weekly backup, which can be up to seven days old.',
      ],
      variant: 'danger', confirmLabel: 'Delete expense', requireExactInput: 'DELETE',
    });
    if (!confirmed) return;
    const result = await deleteExpense(x.id);
    if (result?.error) { toast.error('Could not delete the expense: ' + result.error); return; }
    await refetchPayments();
    toast.success('Expense deleted');
  };

  // ---- New vendor, without leaving the expense ----
  const openVendor = () => { setVendorForm({ name: '', phone: '', gstin: '', category: '', payment_terms: '0' }); setShowVendor(true); };
  const saveVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vendorForm.name.trim()) { toast.error('Enter the vendor name'); return; }
    setVendorBusy(true);
    try {
      const res: any = await createVendor({
        name: vendorForm.name.trim(), phone: vendorForm.phone.trim() || null, gstin: vendorForm.gstin.trim() || null,
        category: vendorForm.category || null, payment_terms: parseInt(vendorForm.payment_terms) || 0, is_active: true,
      } as any);
      if (res?.error || !res?.data) { toast.error('Could not add the vendor: ' + (res?.error || 'no answer from the database')); return; }
      setAddedVendors(a => [...a, res.data]);
      setField({ vendor_id: res.data.id });
      toast.success(`${res.data.name} added. It is now in Finance → Vendors too.`);
      setShowVendor(false);
    } finally { setVendorBusy(false); }
  };

  // ---- Paying a credit expense ----
  const openPay = (x: any) => {
    setPayTarget(x);
    setPayForm({ amount: leftOf(x) > 0 ? String(leftOf(x)) : '', date: today(), account: activeAccounts[0]?.id || '', note: '' });
  };
  const submitPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    const amount = parseFloat(payForm.amount);
    const left = leftOf(payTarget);
    if (!amount || amount <= 0) { toast.error('Enter an amount more than zero'); return; }
    if (amount > left) { toast.error(`Only ${formatInr(left)} is still due on this expense`); return; }
    if (!payForm.account) { toast.error('Choose the CMYK account the money is paid from'); return; }
    setPaying(true);
    try {
      const res = await payExpense({ expense_id: payTarget.id, amount, cmyk_account_id: payForm.account, payment_date: payForm.date, note: payForm.note, created_by: profile?.id || null });
      if (res?.error) { toast.error('Could not record the payment: ' + res.error); return; }
      toast.success(amount >= left ? 'Paid in full' : `${formatInr(amount)} paid. ${formatInr(left - amount)} still due.`);
      setPayTarget(null);
    } finally { setPaying(false); }
  };
  const undoPayment = async (p: any) => {
    const { confirmed } = await askConfirm({
      title: 'Remove this payment?',
      message: `${formatInr(Number(p.amount))} paid on ${niceDate(p.payment_date)} from ${accountName(p.cmyk_account_id) || 'the account'} is taken back. The expense shows it as still due, and the account balance goes up by the same amount.`,
      variant: 'danger', confirmLabel: 'Remove payment',
    });
    if (!confirmed) return;
    const res = await removePayment(p.id);
    if (res?.error) toast.error('Could not remove the payment: ' + res.error); else toast.success('Payment removed');
  };
  const payLive = payTarget ? (expenses || []).find(e => e.id === payTarget.id) || payTarget : null;

  const statusBadge = (x: any) => {
    const st = stateOf(x);
    if (st === 'now') {
      const acc = accountName((paymentsByExpense[x.id] || [])[0]?.cmyk_account_id);
      return acc ? <StatusBadge>{acc}</StatusBadge> : <StatusBadge tone="warning">No account</StatusBadge>;
    }
    if (st === 'paid') return <StatusBadge tone="good">Paid</StatusBadge>;
    if (st === 'overdue') return <StatusBadge tone="bad">Overdue since {shortDate(x.due_date)}</StatusBadge>;
    if (st === 'part') return <StatusBadge tone="warning">Part paid, due {shortDate(x.due_date)}</StatusBadge>;
    return <StatusBadge tone="info">Due {shortDate(x.due_date)}</StatusBadge>;
  };

  return (
    <div className="space-y-4">
      <PageHeader title="CMYK expenses" subtitle="Day-to-day running costs of the print counter, and what is owed to vendors."
        main={<Button onClick={openAdd}><Plus />Add expense</Button>}
        second={<Button variant="outline" onClick={() => setShowCats(true)}>Categories</Button>} />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="Due to vendors" value={busy ? '—' : formatInr(totalDue)} hint="Expenses paid later, not yet paid"
          tone={!busy && totalDue > 0 ? 'warning' : 'plain'} active={filterStatus === 'due'} onClick={() => setFilterStatus(filterStatus === 'due' ? 'all' : 'due')} />
        <StatTile label="Overdue" value={busy ? '—' : formatInr(totalOverdue)} hint="Past the due date"
          tone={!busy && totalOverdue > 0 ? 'bad' : 'plain'} active={filterStatus === 'overdue'} onClick={() => setFilterStatus(filterStatus === 'overdue' ? 'all' : 'overdue')} />
      </div>

      {!busy && dueByVendor.length > 0 && (
        <div className="rounded-lg border bg-card">
          <div className="border-b px-4 py-3"><h2 className="text-base font-semibold">Vendor dues</h2></div>
          <ScrollList size="sm" className="divide-y">
            {dueByVendor.map(v => /* bounded: inside ScrollList */ (
              <Button key={v.id} variant="ghost" className="h-auto w-full justify-between rounded-none px-4 py-2 text-left font-normal" onClick={() => setFilterVendor(v.id)}>
                <span className="flex min-w-0 flex-col items-start">
                  <span className="truncate text-sm font-medium">{v.name}</span>
                  <span className="text-xs text-muted-foreground">{v.count} unpaid{v.next ? `, next due ${shortDate(v.next)}` : ''}</span>
                </span>
                <span className="flex items-center gap-2">
                  {v.overdue > 0 && <StatusBadge tone="bad">Overdue</StatusBadge>}
                  <Money value={v.due} className="text-sm font-medium" />
                </span>
              </Button>
            ))}
          </ScrollList>
        </div>
      )}

      {byCategory.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {byCategory.map(c => /* bounded: a dozen categories */ (
            <StatTile key={c.value} label={c.label} value={formatInr(c.total)} active={filterCategory === c.value}
              onClick={() => setFilterCategory(filterCategory === c.value ? 'all' : c.value)} />
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <NativeSelect className="sm:w-44" value={filterCategory} onChange={e => setFilterCategory(e.target.value)}>
          <option value="all">All categories</option>
          {CATS.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
        </NativeSelect>
        <NativeSelect className="sm:w-44" value={filterVendor} onChange={e => setFilterVendor(e.target.value)}>
          <option value="all">All vendors</option>
          {vendorsUsed.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
          {(expenses || []).some(e => e.is_credit && !e.vendor_id) && <option value="none">No vendor named</option>}
        </NativeSelect>
        <NativeSelect className="sm:w-40" value={filterStatus} onChange={e => setFilterStatus(e.target.value as StatusFilter)}>
          <option value="all">All payments</option>
          <option value="due">Not fully paid</option>
          <option value="overdue">Overdue</option>
          <option value="paid">Paid later, now settled</option>
        </NativeSelect>
        <Input type="date" className="sm:w-40" value={filterFrom} onChange={e => setFilterFrom(e.target.value)} />
        <span className="text-sm text-muted-foreground">to</span>
        <Input type="date" className="sm:w-40" value={filterTo} onChange={e => setFilterTo(e.target.value)} />
        {filtering && <Button variant="link" size="sm" onClick={clearFilters}>Clear</Button>}
        {filtered.length > 0 && <span className="ml-auto text-sm">Total <Money value={totalFiltered} className="font-medium" /></span>}
      </div>

      {busy ? <LoadingState /> : filtered.length === 0 ? (
        <EmptyState title={filtering ? 'No expenses match these filters' : 'No expenses yet'} action={!filtering ? <Button variant="outline" onClick={openAdd}>Add expense</Button> : undefined} />
      ) : (
        <div className="divide-y rounded-lg border bg-card">
          {filtered.slice(0, 300).map(x => /* bounded: newest 300 */ {
            const st = stateOf(x);
            const left = leftOf(x);
            const paid = paidOf(x.id);
            const vn = vendorName(x.vendor_id);
            const items = [
              ...(x.is_credit && paid > 0 ? [{ label: 'Payments', onSelect: () => openPay(x) }] : []),
              { label: 'Edit', onSelect: () => openEdit(x) },
              { label: 'Delete', danger: true, onSelect: () => remove(x) },
            ];
            return (
              <div key={x.id} className="flex items-center gap-3 px-4 py-3 hover:bg-muted">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium">{catName(x.category)}</span>
                    <span className="text-xs text-muted-foreground">{niceDate(x.expense_date)}</span>
                    {vn && <span className="text-xs text-muted-foreground">· {vn}</span>}
                    {statusBadge(x)}
                  </div>
                  {x.description && <p className="truncate text-xs text-muted-foreground">{x.description}</p>}
                  {x.is_credit && st !== 'paid' && paid > 0 && <p className="text-xs text-muted-foreground">Paid {formatInr(paid)}, {formatInr(left)} still due</p>}
                </div>
                <Money value={x.amount} className="text-sm font-medium" />
                <RowActions label={catName(x.category)} main={x.is_credit && left > 0 ? { label: 'Pay', onClick: () => openPay(x) } : undefined} items={items} />
              </div>
            );
          })}
        </div>
      )}

      <Dialog open={showModal} onOpenChange={setShowModal}>
        <DialogContent srTitle={editingId ? 'Edit expense' : 'Add expense'} className="max-h-[90vh] max-w-md gap-0 overflow-y-auto p-0 sm:p-0">
          <div className="border-b px-5 py-3"><h2 className="text-base font-semibold">{editingId ? 'Edit expense' : 'Add expense'}</h2></div>
          <form onSubmit={submit}>
            <div className="space-y-3 px-5 py-4">
              <div className="grid grid-cols-2 gap-3">
                <div><label className={label}>Date</label><Input type="date" required value={form.expense_date} onChange={e => setField({ expense_date: e.target.value })} /></div>
                <div><label className={label}>Amount (₹)</label><Input type="number" required min={1} step="0.01" placeholder="0.00" value={form.amount} onChange={e => setField({ amount: e.target.value })} /></div>
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-xs font-medium text-muted-foreground">Category</span>
                  <Button type="button" variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => setShowCats(true)}>Add a category</Button>
                </div>
                <NativeSelect value={form.category} onChange={e => setField({ category: e.target.value })}>
                  {CATS.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
                </NativeSelect>
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-xs font-medium text-muted-foreground">Vendor{form.mode === 'later' ? '' : ' (optional)'}</span>
                  <Button type="button" variant="link" size="sm" className="h-auto p-0 text-xs" onClick={openVendor}>New vendor</Button>
                </div>
                <NativeSelect value={form.vendor_id} onChange={e => setField({ vendor_id: e.target.value })}>
                  <option value="">{form.mode === 'later' ? 'Choose a vendor' : 'No vendor'}</option>
                  {vendorGroups.map(([cat, list]) => (
                    <optgroup key={cat} label={cat}>
                      {list.map(v => /* bounded: the vendor list */ <option key={v.id} value={v.id}>{v.name}</option>)}
                    </optgroup>
                  ))}
                </NativeSelect>
              </div>
              <div>
                <label className={label}>Payment</label>
                {editingId ? (
                  <p className="text-sm">{form.mode === 'later' ? 'Paid later (on credit). This is fixed once the expense is saved.' : 'Paid now.'}</p>
                ) : (
                  <NativeSelect value={form.mode} onChange={e => setField({ mode: e.target.value as 'now' | 'later' })}>
                    <option value="now">Paid now</option>
                    <option value="later">Pay later (on credit)</option>
                  </NativeSelect>
                )}
              </div>
              {form.mode === 'now' ? (
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-xs font-medium text-muted-foreground">Paid from</span>
                    <Link href="/admin/cmyk-print/accounts" className="text-xs text-primary hover:underline">Accounts</Link>
                  </div>
                  {activeAccounts.length === 0 ? (
                    <p className="text-sm text-warning">No CMYK accounts yet. <Link href="/admin/cmyk-print/accounts" className="underline">Add one</Link>.</p>
                  ) : (
                    <NativeSelect value={form.cmyk_account_id} onChange={e => setField({ cmyk_account_id: e.target.value })}>
                      {activeAccounts.map((a: any) => <option key={a.id} value={a.id}>{a.name}</option>)}
                      <option value="">Not from a CMYK account</option>
                    </NativeSelect>
                  )}
                </div>
              ) : (
                <div>
                  <label className={label}>Due date</label>
                  <Input type="date" required value={form.due_date} onChange={e => { dueTouched.current = true; setField({ due_date: e.target.value }); }} />
                  <p className="mt-1 text-xs text-muted-foreground">No money leaves an account until you pay it. It starts from the vendor’s credit days.</p>
                </div>
              )}
              <div><label className={label}>Description</label><Input placeholder="e.g. Diesel for delivery" value={form.description} onChange={e => setField({ description: e.target.value })} /></div>
            </div>
            <div className="flex justify-end gap-2 border-t px-5 py-3">
              <Button type="button" variant="outline" onClick={() => setShowModal(false)}>Cancel</Button>
              <Button type="submit" disabled={submitting}>{submitting ? 'Saving…' : 'Save'}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={showVendor} onOpenChange={setShowVendor}>
        <DialogContent srTitle="New vendor" className="max-h-[90vh] max-w-md gap-0 overflow-y-auto p-0 sm:p-0">
          <div className="border-b px-5 py-3"><h2 className="text-base font-semibold">New vendor</h2></div>
          <form onSubmit={saveVendor}>
            <div className="space-y-3 px-5 py-4">
              <div><label className={label}>Name</label><Input required placeholder="e.g. Rajkot Transport" value={vendorForm.name} onChange={e => setVendorForm({ ...vendorForm, name: e.target.value })} /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className={label}>Phone</label><Input type="tel" value={vendorForm.phone} onChange={e => setVendorForm({ ...vendorForm, phone: e.target.value })} /></div>
                <div><label className={label}>GST number</label><Input value={vendorForm.gstin} onChange={e => setVendorForm({ ...vendorForm, gstin: e.target.value })} /></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={label}>Category</label>
                  <NativeSelect value={vendorForm.category} onChange={e => setVendorForm({ ...vendorForm, category: e.target.value })}>
                    <option value="">None</option>
                    {((vendorCats || []) as any[]).map(c => /* bounded: the vendor categories */ <option key={c.name} value={c.name}>{c.name}</option>)}
                  </NativeSelect>
                </div>
                <div><label className={label}>Credit days</label><Input type="number" min={0} value={vendorForm.payment_terms} onChange={e => setVendorForm({ ...vendorForm, payment_terms: e.target.value })} /></div>
              </div>
              <p className="text-xs text-muted-foreground">The vendor is saved in the shared list, so it also appears in Finance → Vendors. Credit days set the due date of an expense paid later.</p>
            </div>
            <div className="flex justify-end gap-2 border-t px-5 py-3">
              <Button type="button" variant="outline" onClick={() => setShowVendor(false)}>Cancel</Button>
              <Button type="submit" disabled={vendorBusy}>{vendorBusy ? 'Adding…' : 'Add vendor'}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!payTarget} onOpenChange={o => { if (!o) setPayTarget(null); }}>
        <DialogContent srTitle="Pay an expense" className="max-h-[90vh] max-w-md gap-0 overflow-y-auto p-0 sm:p-0">
          {payLive && (<>
            <div className="border-b px-5 py-3">
              <h2 className="text-base font-semibold">{vendorName(payLive.vendor_id) || catName(payLive.category)}</h2>
              <p className="text-xs text-muted-foreground">{catName(payLive.category)}, {niceDate(payLive.expense_date)}{payLive.due_date ? `, due ${niceDate(payLive.due_date)}` : ''}</p>
            </div>
            <div className="grid grid-cols-3 gap-3 px-5 pt-4">
              <StatTile label="Expense" value={formatInr(payLive.amount)} />
              <StatTile label="Paid" value={formatInr(paidOf(payLive.id))} />
              <StatTile label="Still due" value={formatInr(leftOf(payLive))} tone={leftOf(payLive) > 0 ? 'warning' : 'good'} />
            </div>
            {leftOf(payLive) > 0 ? (
              <form onSubmit={submitPay}>
                <div className="space-y-3 px-5 py-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div><label className={label}>Amount (₹)</label><Input type="number" required min={1} max={leftOf(payLive)} step="0.01" value={payForm.amount} onChange={e => setPayForm({ ...payForm, amount: e.target.value })} /></div>
                    <div><label className={label}>Date</label><Input type="date" required value={payForm.date} onChange={e => setPayForm({ ...payForm, date: e.target.value })} /></div>
                  </div>
                  <div>
                    <label className={label}>Paid from</label>
                    <NativeSelect value={payForm.account} onChange={e => setPayForm({ ...payForm, account: e.target.value })}>
                      {activeAccounts.map((a: any) => <option key={a.id} value={a.id}>{a.name}</option>)}
                    </NativeSelect>
                  </div>
                  <div><label className={label}>Note</label><Input placeholder="e.g. Part payment, cheque no." value={payForm.note} onChange={e => setPayForm({ ...payForm, note: e.target.value })} /></div>
                </div>
                <div className="flex justify-end gap-2 border-t px-5 py-3">
                  <Button type="button" variant="outline" onClick={() => setPayTarget(null)}>Cancel</Button>
                  <Button type="submit" disabled={paying || activeAccounts.length === 0}>{paying ? 'Saving…' : 'Record payment'}</Button>
                </div>
              </form>
            ) : (
              <div className="px-5 py-4 text-sm text-muted-foreground">This expense is paid in full.</div>
            )}
            {(paymentsByExpense[payLive.id] || []).length > 0 && (
              <div className="border-t px-5 py-4">
                <h3 className="mb-2 text-sm font-medium">Payments made</h3>
                <ScrollList size="sm" className="divide-y rounded-md border">
                  {(paymentsByExpense[payLive.id] || []).map((p: any) => /* bounded: inside ScrollList */ (
                    <div key={p.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                      <div className="min-w-0">
                        <p>{niceDate(p.payment_date)}, {accountName(p.cmyk_account_id) || 'account'}</p>
                        {p.note && <p className="truncate text-xs text-muted-foreground">{p.note}</p>}
                      </div>
                      <div className="flex items-center gap-1">
                        <Money value={Number(p.amount)} className="font-medium" />
                        {payLive.is_credit && <RowActions label="payment" items={[{ label: 'Remove payment', danger: true, onSelect: () => undoPayment(p) }]} />}
                      </div>
                    </div>
                  ))}
                </ScrollList>
              </div>
            )}
            {leftOf(payLive) <= 0 && <div className="flex justify-end border-t px-5 py-3"><Button variant="outline" onClick={() => setPayTarget(null)}>Done</Button></div>}
          </>)}
        </DialogContent>
      </Dialog>

      <Dialog open={showCats} onOpenChange={setShowCats}>
        <DialogContent srTitle="Expense categories" className="max-w-md gap-0 p-0 sm:p-0">
          <div className="border-b px-5 py-3"><h2 className="text-base font-semibold">Expense categories</h2></div>
          <div className="space-y-3 px-5 py-4">
            <form onSubmit={addCategory}>
              <label className={label}>New category</label>
              <div className="flex gap-2">
                <Input className="flex-1" placeholder="e.g. Packaging" maxLength={30} value={newCat} onChange={e => setNewCat(e.target.value)} />
                <Button type="submit" variant="outline" disabled={catBusy || !newCat.trim()}>{catBusy ? 'Adding…' : 'Add'}</Button>
              </div>
            </form>
            <ScrollList size="lg" className="divide-y rounded-md border">
              {CATS.map(c => (
                <div key={c.value} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                  <span>{c.label}</span>
                  {c.is_system || !c.id ? <span className="text-xs text-muted-foreground">Built in</span>
                    : <RowActions label={c.label} items={[{ label: 'Remove category', danger: true, onSelect: () => removeCategory(c) }]} />}
                </div>
              ))}
            </ScrollList>
            <p className="text-xs text-muted-foreground">A category already used by an expense cannot be removed. Other always stays.</p>
          </div>
          <div className="flex justify-end border-t px-5 py-3"><Button variant="outline" onClick={() => setShowCats(false)}>Done</Button></div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
