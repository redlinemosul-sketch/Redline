import React, { useMemo, useState } from 'react';
import { Lock, Plus } from 'lucide-react';
import type { CashTransaction, DailyClosing, Expense } from '../../types/erp';
import { calculateCashDrawerSummary, toDateKey } from '../../utils/erpCalculations';
import {
  CASH_TX_LABELS,
  EXPENSE_CATEGORIES,
  formatDateTime,
  formatIQD,
  PAYMENT_METHOD_LABELS,
} from '../../utils/formatters';
import {
  closeDayCashDrawer,
  recordCashAdjustment,
  recordExpense,
  type ActorContext,
} from '../../firebase/erpService';
import { Modal } from '../common/Modal';

interface ExpensesCashViewProps {
  actor: ActorContext;
  expenses: Expense[];
  cashTransactions: CashTransaction[];
  dailyClosings: DailyClosing[];
  onRefresh: () => Promise<void>;
  notify: (msg: string, type?: 'success' | 'error') => void;
}

export function ExpensesCashView({
  actor,
  expenses,
  cashTransactions,
  dailyClosings,
  onRefresh,
  notify,
}: ExpensesCashViewProps) {
  const [tab, setTab] = useState<'cash' | 'expenses' | 'closings'>('cash');
  const [expOpen, setExpOpen] = useState(false);
  const [expCat, setExpCat] = useState(EXPENSE_CATEGORIES[0]);
  const [expAmt, setExpAmt] = useState(0);
  const [expDesc, setExpDesc] = useState('');
  const [expMethod, setExpMethod] = useState<'cash' | 'card' | 'transfer'>('cash');
  const [expDate, setExpDate] = useState(toDateKey());

  const [adjOpen, setAdjOpen] = useState(false);
  const [adjType, setAdjType] = useState<'opening' | 'deposit' | 'withdrawal'>('opening');
  const [adjAmt, setAdjAmt] = useState(0);
  const [adjDesc, setAdjDesc] = useState('');

  const [closeOpen, setCloseOpen] = useState(false);
  const [actualCounted, setActualCounted] = useState(0);
  const [closeNotes, setCloseNotes] = useState('');

  const todayKey = toDateKey();
  const todayCashTx = useMemo(
    () => cashTransactions.filter((t) => t.txDate === todayKey),
    [cashTransactions, todayKey],
  );
  const allCashSummary = useMemo(() => calculateCashDrawerSummary(cashTransactions), [cashTransactions]);
  const todayCashSummary = useMemo(() => calculateCashDrawerSummary(todayCashTx), [todayCashTx]);

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (expAmt <= 0 || !expDesc.trim()) return;
    await recordExpense({
      category: expCat,
      amountIQD: expAmt,
      description: expDesc,
      paymentMethod: expMethod,
      expenseDate: expDate,
      actor,
    });
    setExpOpen(false);
    setExpAmt(0);
    setExpDesc('');
    notify('تم تسجيل المصروف وتحديث الصندوق وصافي الربح.');
    await onRefresh();
  };

  const handleCashAdj = async (e: React.FormEvent) => {
    e.preventDefault();
    if (adjAmt <= 0 || !adjDesc.trim()) return;
    await recordCashAdjustment({
      type: adjType,
      amountIQD: adjAmt,
      description: adjDesc,
      txDate: todayKey,
      actor,
    });
    setAdjOpen(false);
    setAdjAmt(0);
    setAdjDesc('');
    notify('تم توثيق حركة الصندوق.');
    await onRefresh();
  };

  const handleCloseDay = async (e: React.FormEvent) => {
    e.preventDefault();
    await closeDayCashDrawer({
      closingDate: todayKey,
      openingBalanceIQD: todayCashSummary.openingBalanceIQD,
      cashSalesIQD: todayCashSummary.cashSalesIQD,
      debtCollectionsIQD: todayCashSummary.debtCollectionsIQD,
      cashPurchasesIQD: todayCashSummary.cashPurchasesIQD,
      expensesIQD: todayCashSummary.expensesIQD,
      refundsIQD: todayCashSummary.refundsIQD,
      withdrawalsIQD: todayCashSummary.withdrawalsIQD,
      expectedBalanceIQD: allCashSummary.expectedBalanceIQD,
      actualCountedIQD: actualCounted,
      notes: closeNotes,
      actor,
    });
    setCloseOpen(false);
    setCloseNotes('');
    notify('تم إغلاق اليوم وتوثيق مطابقة الصندوق النقدي.');
    await onRefresh();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-950">المصروفات والصندوق النقدي</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            المبيعات الآجلة مفصولة تماماً عن النقد الفعلي الموجود في الصندوق.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setAdjOpen(true)}
            className="h-10 px-4 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-800 hover:bg-slate-50"
          >
            إيداع / سحب / افتتاحي
          </button>
          <button
            type="button"
            onClick={() => {
              setActualCounted(allCashSummary.expectedBalanceIQD);
              setCloseOpen(true);
            }}
            className="h-10 px-4 bg-obsidian-950 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 hover:bg-obsidian-800"
          >
            <Lock className="w-3.5 h-3.5" /> إغلاق اليوم
          </button>
          <button
            type="button"
            onClick={() => setExpOpen(true)}
            className="h-10 px-4 bg-red-600 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 hover:bg-red-700"
          >
            <Plus className="w-4 h-4" /> مصروف جديد
          </button>
        </div>
      </div>

      {/* Live Cash Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-obsidian-950 text-white rounded-xl p-5 border border-obsidian-800">
          <div className="text-xs text-slate-400">الرصيد النقدي الفعلي بالصندوق</div>
          <div className="text-2xl font-extrabold font-mono tabular-nums mt-1">
            {formatIQD(allCashSummary.expectedBalanceIQD)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">مبيعات نقدية اليوم</div>
          <div className="text-xl font-extrabold font-mono text-emerald-700 tabular-nums mt-1">
            {formatIQD(todayCashSummary.cashSalesIQD)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">تحصيل ديون اليوم</div>
          <div className="text-xl font-extrabold font-mono text-slate-950 tabular-nums mt-1">
            {formatIQD(todayCashSummary.debtCollectionsIQD)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">مصروفات اليوم النقدية</div>
          <div className="text-xl font-extrabold font-mono text-red-600 tabular-nums mt-1">
            {formatIQD(todayCashSummary.expensesIQD)}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
        <button type="button" onClick={() => setTab('cash')} className={`px-4 py-2 text-xs font-bold rounded-md ${tab === 'cash' ? 'bg-white text-slate-950' : 'text-slate-600'}`}>حركات الصندوق ({cashTransactions.length})</button>
        <button type="button" onClick={() => setTab('expenses')} className={`px-4 py-2 text-xs font-bold rounded-md ${tab === 'expenses' ? 'bg-white text-slate-950' : 'text-slate-600'}`}>المصروفات ({expenses.length})</button>
        <button type="button" onClick={() => setTab('closings')} className={`px-4 py-2 text-xs font-bold rounded-md ${tab === 'closings' ? 'bg-white text-slate-950' : 'text-slate-600'}`}>إغلاقات الأيام ({dailyClosings.length})</button>
      </div>

      {tab === 'cash' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="py-3 px-4 text-right font-bold">التاريخ</th>
                <th className="py-3 px-3 text-right font-bold">النوع</th>
                <th className="py-3 px-3 text-right font-bold">البيان</th>
                <th className="py-3 px-4 text-left font-bold">المبلغ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {cashTransactions.length === 0 ? (
                <tr><td colSpan={4} className="py-10 text-center text-slate-500">لا توجد حركات صندوق مسجلة.</td></tr>
              ) : (
                cashTransactions.map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-2.5 px-4 text-slate-500">{tx.txDate}</td>
                    <td className="py-2.5 px-3 font-semibold">{CASH_TX_LABELS[tx.type]}</td>
                    <td className="py-2.5 px-3 text-slate-700">{tx.description}</td>
                    <td className={`py-2.5 px-4 text-left font-mono font-bold tabular-nums ${tx.signedAmountIQD >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                      {tx.signedAmountIQD >= 0 ? '+' : '-'}{formatIQD(tx.amountIQD)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'expenses' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="py-3 px-4 text-right font-bold">التاريخ</th>
                <th className="py-3 px-3 text-right font-bold">التصنيف</th>
                <th className="py-3 px-3 text-right font-bold">الوصف</th>
                <th className="py-3 px-3 text-center font-bold">طريقة الدفع</th>
                <th className="py-3 px-4 text-left font-bold">المبلغ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {expenses.length === 0 ? (
                <tr><td colSpan={5} className="py-10 text-center text-slate-500">لا توجد مصروفات مسجلة.</td></tr>
              ) : (
                expenses.map((e) => (
                  <tr key={e.id}>
                    <td className="py-2.5 px-4 text-slate-500">{e.expenseDate}</td>
                    <td className="py-2.5 px-3 font-bold text-slate-900">{e.category}</td>
                    <td className="py-2.5 px-3 text-slate-700">{e.description}</td>
                    <td className="py-2.5 px-3 text-center">{PAYMENT_METHOD_LABELS[e.paymentMethod]}</td>
                    <td className="py-2.5 px-4 text-left font-mono font-bold text-red-600 tabular-nums">{formatIQD(e.amountIQD)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'closings' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="py-3 px-4 text-right font-bold">التاريخ</th>
                <th className="py-3 px-3 text-left font-bold">المتوقع</th>
                <th className="py-3 px-3 text-left font-bold">الفعلي المعدود</th>
                <th className="py-3 px-3 text-left font-bold">الفرق</th>
                <th className="py-3 px-4 text-right font-bold">بواسطة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {dailyClosings.length === 0 ? (
                <tr><td colSpan={5} className="py-10 text-center text-slate-500">لم يتم تسجيل أي إغلاق يومي بعد.</td></tr>
              ) : (
                dailyClosings.map((c) => (
                  <tr key={c.id}>
                    <td className="py-2.5 px-4">{c.closingDate} · {formatDateTime(c.createdAt)}</td>
                    <td className="py-2.5 px-3 text-left font-mono tabular-nums">{formatIQD(c.expectedBalanceIQD)}</td>
                    <td className="py-2.5 px-3 text-left font-mono font-bold tabular-nums">{formatIQD(c.actualCountedIQD)}</td>
                    <td className={`py-2.5 px-3 text-left font-mono font-bold tabular-nums ${c.varianceIQD === 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                      {formatIQD(c.varianceIQD)}
                    </td>
                    <td className="py-2.5 px-4">{c.closedByName}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={expOpen} onClose={() => setExpOpen(false)} title="تسجيل مصروف تشغيلي" size="sm">
        <form onSubmit={handleSaveExpense} className="space-y-4">
          <select value={expCat} onChange={(e) => setExpCat(e.target.value)} className="w-full h-11 px-3 rounded-lg border border-slate-300 bg-white text-sm">
            {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <input required type="number" min={1} placeholder="المبلغ (د.ع)" value={expAmt || ''} onChange={(e) => setExpAmt(Number(e.target.value) || 0)} className="w-full h-11 px-3 rounded-lg border border-slate-300 font-mono text-sm" />
          <input required placeholder="الوصف *" value={expDesc} onChange={(e) => setExpDesc(e.target.value)} className="w-full h-11 px-3 rounded-lg border border-slate-300 text-sm" />
          <select value={expMethod} onChange={(e) => setExpMethod(e.target.value as 'cash' | 'card' | 'transfer')} className="w-full h-11 px-3 rounded-lg border border-slate-300 bg-white text-sm">
            <option value="cash">نقداً (يُخصم من الصندوق)</option>
            <option value="transfer">تحويل</option>
            <option value="card">بطاقة</option>
          </select>
          <input type="date" value={expDate} onChange={(e) => setExpDate(e.target.value)} className="w-full h-11 px-3 rounded-lg border border-slate-300 font-mono text-sm" />
          <button type="submit" className="w-full h-11 bg-red-600 text-white rounded-lg font-bold text-sm">حفظ المصروف</button>
        </form>
      </Modal>

      <Modal open={adjOpen} onClose={() => setAdjOpen(false)} title="حركة يدوية في الصندوق" size="sm">
        <form onSubmit={handleCashAdj} className="space-y-4">
          <select value={adjType} onChange={(e) => setAdjType(e.target.value as 'opening' | 'deposit' | 'withdrawal')} className="w-full h-11 px-3 rounded-lg border border-slate-300 bg-white text-sm">
            <option value="opening">رصيد افتتاحي</option>
            <option value="deposit">إيداع نقدي</option>
            <option value="withdrawal">سحب نقدي</option>
          </select>
          <input required type="number" min={1} placeholder="المبلغ (د.ع)" value={adjAmt || ''} onChange={(e) => setAdjAmt(Number(e.target.value) || 0)} className="w-full h-11 px-3 rounded-lg border border-slate-300 font-mono text-sm" />
          <input required placeholder="البيان / السبب *" value={adjDesc} onChange={(e) => setAdjDesc(e.target.value)} className="w-full h-11 px-3 rounded-lg border border-slate-300 text-sm" />
          <button type="submit" className="w-full h-11 bg-slate-950 text-white rounded-lg font-bold text-sm">توثيق الحركة</button>
        </form>
      </Modal>

      <Modal open={closeOpen} onClose={() => setCloseOpen(false)} title="إغلاق اليوم ومطابقة الصندوق" size="sm">
        <form onSubmit={handleCloseDay} className="space-y-4">
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-1 text-xs">
            <div className="flex justify-between"><span>الرصيد المحسوب بالنظام:</span><strong className="font-mono">{formatIQD(allCashSummary.expectedBalanceIQD)}</strong></div>
            <div className="flex justify-between"><span>الفرق المتوقع:</span><strong className={`font-mono ${actualCounted - allCashSummary.expectedBalanceIQD === 0 ? 'text-emerald-700' : 'text-red-600'}`}>{formatIQD(actualCounted - allCashSummary.expectedBalanceIQD)}</strong></div>
          </div>
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-700">النقد الفعلي المعدود في الصندوق (د.ع)</span>
            <input required type="number" min={0} value={actualCounted} onChange={(e) => setActualCounted(Number(e.target.value) || 0)} className="w-full h-11 px-3 rounded-lg border border-slate-300 font-mono text-sm" />
          </label>
          <input placeholder="ملاحظات الإغلاق" value={closeNotes} onChange={(e) => setCloseNotes(e.target.value)} className="w-full h-11 px-3 rounded-lg border border-slate-300 text-sm" />
          <button type="submit" className="w-full h-11 bg-obsidian-950 text-white rounded-lg font-bold text-sm hover:bg-red-600">تأكيد إغلاق اليوم</button>
        </form>
      </Modal>
    </div>
  );
}
