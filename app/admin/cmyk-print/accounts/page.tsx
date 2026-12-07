'use client';

// CMYK · Accounts (rebuilt 25 Nov 2026 to the design guide). 7 Dec 2026: money paid out now comes from expense PAYMENTS, so an expense
// paid later only leaves an account on the day it is paid. Old page: backups/CMYK_VENDORS_before_2026-12-07.

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { useCMYKAccounts, usePOSSales, useCMYKClientPayments, useCMYKExpenses, useCMYKExpensePayments, useCMYKTransfers } from '@/lib/hooks';
import { useConfirm } from '@/components/ConfirmModal';
import { toast } from '@/lib/toast';
import { PageHeader, StatTile, StatusBadge, RowActions, LoadingState, EmptyState, Money, formatInr } from '@/components/blocks';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent } from '@/components/ui/dialog';

const fmt = (n: number) => formatInr(n || 0);
const TYPE_NAME: Record<string, string> = { cash: 'Cash', upi: 'UPI', bank: 'Bank' };
const th = 'px-3 py-2 text-left text-xs font-medium text-muted-foreground';
const thr = `${th} text-right`;
const td = 'px-3 py-2 text-right tabular-nums';
const label = 'mb-1 block text-xs font-medium text-muted-foreground';

type FormState = { id: string; name: string; type: 'cash' | 'upi' | 'bank'; opening_balance: string; is_active: boolean };
const EMPTY: FormState = { id: '', name: '', type: 'cash', opening_balance: '0', is_active: true };

export default function CMYKAccountsPage() {
  const { cmykAccounts, loading, createAccount, updateAccount, deleteAccount } = useCMYKAccounts();
  const { sales } = usePOSSales();
  const { payments } = useCMYKClientPayments();
  const { expenses, loading: expLoading } = useCMYKExpenses();
  const { payments: expPayments, loading: payLoading } = useCMYKExpensePayments();
  const { transfers } = useCMYKTransfers();
  const askConfirm = useConfirm();

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [saving, setSaving] = useState(false);

  // Money received into each CMYK account = POS sales collected + client payments.
  const receivedByAccount = useMemo(() => {
    const map: Record<string, number> = {};
    (sales || []).forEach((s: any) => {
      if (s.cmyk_account_id) map[s.cmyk_account_id] = (map[s.cmyk_account_id] || 0) + (Number(s.amount_received) || 0);
    });
    (payments || []).forEach((p: any) => {
      if (p.cmyk_account_id) map[p.cmyk_account_id] = (map[p.cmyk_account_id] || 0) + (Number(p.amount) || 0);
    });
    return map;
  }, [sales, payments]);

  // Money paid OUT of each account = the expense payments made from it. An expense bought on credit
  // leaves no account until it is paid, and an expense with no account is deliberately excluded
  // (it can't be attributed, so guessing would make the balance wrong).
  const paidByAccount = useMemo(() => {
    const map: Record<string, number> = {};
    (expPayments || []).forEach((p: any) => {
      if (p.cmyk_account_id) map[p.cmyk_account_id] = (map[p.cmyk_account_id] || 0) + (Number(p.amount) || 0);
    });
    return map;
  }, [expPayments]);

  // What has been paid against each expense, so we can tell "no account" from "not paid yet".
  const paidByExpense = useMemo(() => {
    const map: Record<string, number> = {};
    (expPayments || []).forEach((p: any) => { map[p.expense_id] = (map[p.expense_id] || 0) + (Number(p.amount) || 0); });
    return map;
  }, [expPayments]);

  // Money moved between CMYK accounts (e.g. petty cash top-ups): + into the account, − out of it.
  const movedByAccount = useMemo(() => {
    const map: Record<string, number> = {};
    (transfers || []).forEach((t: any) => {
      const amt = Number(t.amount) || 0;
      map[t.to_account_id] = (map[t.to_account_id] || 0) + amt;
      map[t.from_account_id] = (map[t.from_account_id] || 0) - amt;
    });
    return map;
  }, [transfers]);

  // Paid-now expenses that never named an account.
  const untaggedExpenses = useMemo(
    () => (expenses || []).reduce(
      (sum: number, e: any) => sum + (e.is_credit ? 0 : Math.max(0, (Number(e.amount) || 0) - (paidByExpense[e.id] || 0))),
      0
    ),
    [expenses, paidByExpense]
  );

  // Bought on credit and not yet paid. Not in any balance until it is paid.
  const dueToVendors = useMemo(
    () => (expenses || []).reduce(
      (sum: number, e: any) => sum + (e.is_credit ? Math.max(0, (Number(e.amount) || 0) - (paidByExpense[e.id] || 0)) : 0),
      0
    ),
    [expenses, paidByExpense]
  );

  // Billed but not yet collected — the figure that used to silently disappear.
  const outstanding = useMemo(
    () => (sales || []).reduce(
      (sum: number, s: any) => sum + Math.max(0, (Number(s.total_amount) || 0) - (Number(s.amount_received) || 0)),
      0
    ),
    [sales]
  );

  const accounts = (cmykAccounts || []) as any[];
  // A balance is only trustworthy once the payments have loaded too; until then show a dash, never a calm figure.
  const busy = loading || payLoading || expLoading;
  const balanceOf = (a: any) =>
    (Number(a.opening_balance) || 0) + (receivedByAccount[a.id] || 0) - (paidByAccount[a.id] || 0) + (movedByAccount[a.id] || 0);
  const totalInHand = accounts.reduce((sum, a) => sum + balanceOf(a), 0);
  const totalReceived = accounts.reduce((sum, a) => sum + (receivedByAccount[a.id] || 0), 0);
  const totalPaid = accounts.reduce((sum, a) => sum + (paidByAccount[a.id] || 0), 0);

  const openAdd = () => { setForm(EMPTY); setShowForm(true); };
  const openEdit = (a: any) => {
    setForm({ id: a.id, name: a.name, type: a.type, opening_balance: String(a.opening_balance ?? 0), is_active: a.is_active !== false });
    setShowForm(true);
  };

  const handleSave = async () => {
    if (!form.name.trim()) { toast.error('Enter an account name'); return; }
    setSaving(true);
    const payload = {
      name: form.name.trim(),
      type: form.type,
      opening_balance: parseFloat(form.opening_balance) || 0,
      is_active: form.is_active,
    };
    const { error } = form.id ? await updateAccount(form.id, payload) : await createAccount(payload as any);
    setSaving(false);
    if (error) { toast.error(error); return; }
    toast.success(form.id ? 'Account updated' : 'Account added');
    setShowForm(false);
  };

  const handleDelete = async (a: any) => {
    const received = receivedByAccount[a.id] || 0;
    const paidOut = paidByAccount[a.id] || 0;
    if (received > 0 || paidOut > 0 || (movedByAccount[a.id] || 0) !== 0 || a.is_petty_cash) {
      toast.error('This account already has receipts or expenses against it. Deactivate it instead of deleting.');
      return;
    }
    const { confirmed } = await askConfirm({
      title: `Delete ${a.name}?`,
      message: 'This removes the account. It cannot be undone.',
      variant: 'danger',
      confirmLabel: 'Delete',
    });
    if (!confirmed) return;
    const { error } = await deleteAccount(a.id);
    if (error) { toast.error(error); return; }
    toast.success('Account deleted');
  };

  return (
    <div className="space-y-4">
      <PageHeader title="CMYK accounts" subtitle="The counter's own cash, UPI and bank accounts, kept apart from company banking."
        main={<Button onClick={openAdd}><Plus />Add account</Button>} />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatTile label="Money in CMYK accounts" value={busy ? '—' : fmt(totalInHand)} hint="Opening + received − paid out" />
        <StatTile label="Received" value={busy ? '—' : fmt(totalReceived)} hint="Bills paid at the counter and client payments" />
        <StatTile label="Paid out" value={busy ? '—' : fmt(totalPaid)} hint="Expenses paid from an account" />
      </div>

      {!busy && (outstanding > 0 || untaggedExpenses > 0 || dueToVendors > 0) && (
        <div className="space-y-1.5 rounded-md border p-3 text-sm">
          {outstanding > 0 && (
            <p className="flex flex-wrap items-center justify-between gap-2">
              <span><Money value={outstanding} tone="warning" className="font-medium" /> billed but not yet collected. It is not in the balance above.</span>
              <Link href="/admin/cmyk-print/sales" className="text-primary hover:underline">See unpaid bills</Link>
            </p>
          )}
          {dueToVendors > 0 && (
            <p className="flex flex-wrap items-center justify-between gap-2">
              <span><Money value={dueToVendors} tone="warning" className="font-medium" /> is due to vendors for expenses paid later. It leaves an account on the day you pay it.</span>
              <Link href="/admin/cmyk-print/expenses" className="text-primary hover:underline">See vendor dues</Link>
            </p>
          )}
          {untaggedExpenses > 0 && (
            <p className="flex flex-wrap items-center justify-between gap-2 text-muted-foreground">
              <span><Money value={untaggedExpenses} className="font-medium" /> of expenses have no account, so they are not taken off any balance.</span>
              <Link href="/admin/cmyk-print/expenses" className="text-primary hover:underline">Tag them</Link>
            </p>
          )}
        </div>
      )}

      {busy ? <LoadingState /> : accounts.length === 0 ? (
        <EmptyState title="No CMYK accounts yet" hint="Add the counter cash box and each UPI number that takes payments." action={<Button variant="outline" onClick={openAdd}>Add account</Button>} />
      ) : (
        <div className="overflow-x-auto rounded-md border bg-card">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="border-b bg-muted"><tr>
              <th className={th}>Account</th><th className={th}>Type</th><th className={thr}>Opening</th><th className={thr}>Received</th>
              <th className={thr}>Paid out</th><th className={thr}>Balance</th><th className={th}></th>
            </tr></thead>
            <tbody className="divide-y">
              {accounts.map(a => /* bounded: a handful of accounts */ {
                const moved = movedByAccount[a.id] || 0;
                const balance = balanceOf(a);
                return (
                  <tr key={a.id} className={a.is_active === false ? 'text-muted-foreground' : ''}>
                    <td className="px-3 py-2 font-medium">
                      <span className="flex flex-wrap items-center gap-1.5">{a.name}
                        {a.is_petty_cash && <StatusBadge>Petty cash</StatusBadge>}
                        {a.is_active === false && <StatusBadge>Inactive</StatusBadge>}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">{TYPE_NAME[a.type] || 'Cash'}</td>
                    <td className={`${td} text-muted-foreground`}>{fmt(Number(a.opening_balance) || 0)}</td>
                    <td className={td}>{fmt(receivedByAccount[a.id] || 0)}</td>
                    <td className={td}>{(paidByAccount[a.id] || 0) > 0 ? fmt(paidByAccount[a.id]) : '—'}</td>
                    <td className={`${td} font-medium`}>
                      <Money value={balance} tone={balance < 0 ? 'bad' : 'plain'} />
                      {moved !== 0 && <span className="block text-xs font-normal text-muted-foreground">includes {moved > 0 ? '+' : '−'}{fmt(Math.abs(moved))} moved</span>}
                    </td>
                    <td className="px-3 py-2">
                      <RowActions label={a.name} items={[{ label: 'Edit', onSelect: () => openEdit(a) }, { label: 'Delete', danger: true, onSelect: () => handleDelete(a) }]} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent srTitle={form.id ? 'Edit account' : 'Add account'} className="max-w-md gap-0 p-0 sm:p-0">
          <div className="border-b px-5 py-3"><h2 className="text-base font-semibold">{form.id ? 'Edit account' : 'Add CMYK account'}</h2></div>
          <div className="space-y-3 px-5 py-4">
            <div><label className={label}>Account name</label><Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="e.g. GPay Satish, Counter cash" /></div>
            <div>
              <label className={label}>Type</label>
              <NativeSelect value={form.type} onChange={e => setForm({ ...form, type: e.target.value as FormState['type'] })}>
                <option value="cash">Cash</option><option value="upi">UPI</option><option value="bank">Bank</option>
              </NativeSelect>
            </div>
            <div><label className={label}>Opening balance (₹)</label><Input type="number" value={form.opening_balance} onChange={e => setForm({ ...form, opening_balance: e.target.value })} /></div>
            {form.id && (
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={form.is_active} onCheckedChange={v => setForm({ ...form, is_active: v === true })} />Active (switched off = hidden from payment lists)
              </label>
            )}
          </div>
          <div className="flex justify-end gap-2 border-t px-5 py-3">
            <Button variant="outline" onClick={() => setShowForm(false)}>Cancel</Button>
            <Button onClick={handleSave} disabled={saving}>{saving ? 'Saving…' : form.id ? 'Save' : 'Add account'}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
