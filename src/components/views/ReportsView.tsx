import React, { useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import type {
  CashTransaction,
  Customer,
  Expense,
  Product,
  Sale,
  SaleReturn,
  Supplier,
} from '../../types/erp';
import {
  calculateCashDrawerSummary,
  calculatePeriodFinancialReport,
  getDateRangePreset,
  toDateKey,
} from '../../utils/erpCalculations';
import { exportRowsToExcel } from '../../utils/excelUtils';
import { formatIQD, PAYMENT_METHOD_LABELS } from '../../utils/formatters';

interface ReportsViewProps {
  products: Product[];
  sales: Sale[];
  returns: SaleReturn[];
  expenses: Expense[];
  customers: Customer[];
  suppliers: Supplier[];
  cashTransactions: CashTransaction[];
}

export function ReportsView({
  products,
  sales,
  returns,
  expenses,
  customers,
  suppliers,
  cashTransactions,
}: ReportsViewProps) {
  const [startDate, setStartDate] = useState(getDateRangePreset('this_month').startDate);
  const [endDate, setEndDate] = useState(toDateKey());
  const [reportTab, setReportTab] = useState<'summary' | 'by_product' | 'by_category' | 'debts' | 'payments'>('summary');

  const summary = useMemo(
    () => calculatePeriodFinancialReport({ sales, returns, expenses, startDate, endDate }),
    [sales, returns, expenses, startDate, endDate],
  );

  const cashSummary = useMemo(
    () =>
      calculateCashDrawerSummary(
        cashTransactions.filter((t) => t.txDate >= startDate && t.txDate <= endDate),
      ),
    [cashTransactions, startDate, endDate],
  );

  const productProfits = useMemo(() => {
    const map = new Map<string, { name: string; category: string; qty: number; revenue: number; cogs: number; profit: number }>();
    const prodCat = new Map(products.map((p) => [p.id, p.category]));
    for (const s of sales) {
      if (s.status === 'cancelled' || s.saleDate < startDate || s.saleDate > endDate) continue;
      for (const item of s.items) {
        const cur = map.get(item.productId) || {
          name: item.productName,
          category: prodCat.get(item.productId) || 'أخرى',
          qty: 0,
          revenue: 0,
          cogs: 0,
          profit: 0,
        };
        cur.qty += item.qty;
        cur.revenue += item.lineTotalIQD;
        cur.cogs += item.lineCOGS;
        cur.profit += item.lineProfitIQD;
        map.set(item.productId, cur);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.profit - a.profit);
  }, [sales, products, startDate, endDate]);

  const categoryProfits = useMemo(() => {
    const map = new Map<string, { category: string; qty: number; revenue: number; profit: number }>();
    for (const p of productProfits) {
      const cur = map.get(p.category) || { category: p.category, qty: 0, revenue: 0, profit: 0 };
      cur.qty += p.qty;
      cur.revenue += p.revenue;
      cur.profit += p.profit;
      map.set(p.category, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.profit - a.profit);
  }, [productProfits]);

  const byPaymentMethod = useMemo(() => {
    const map = new Map<string, { method: string; count: number; total: number }>();
    for (const s of sales) {
      if (s.status === 'cancelled' || s.saleDate < startDate || s.saleDate > endDate) continue;
      const cur = map.get(s.paymentMethod) || { method: PAYMENT_METHOD_LABELS[s.paymentMethod], count: 0, total: 0 };
      cur.count += 1;
      cur.total += s.totalIQD;
      map.set(s.paymentMethod, cur);
    }
    return Array.from(map.values());
  }, [sales, startDate, endDate]);

  const exportCurrentExcel = () => {
    exportRowsToExcel(
      [
        { البند: 'عدد الفواتير', القيمة: summary.invoiceCount },
        { البند: 'مبيعات المفرد (د.ع)', القيمة: summary.retailSalesIQD },
        { البند: 'مبيعات الجملة (د.ع)', القيمة: summary.wholesaleSalesIQD },
        { البند: 'الخصومات (د.ع)', القيمة: summary.discountsIQD },
        { البند: 'المرتجعات (د.ع)', القيمة: summary.returnsTotalIQD },
        { البند: 'صافي المبيعات (د.ع)', القيمة: summary.netSalesIQD },
        { البند: 'تكلفة البضاعة المباعة COGS (د.ع)', القيمة: summary.cogsIQD },
        { البند: 'الربح الإجمالي (د.ع)', القيمة: summary.grossProfitIQD },
        { البند: 'المصروفات التشغيلية (د.ع)', القيمة: summary.expensesIQD },
        { البند: 'صافي الربح (د.ع)', القيمة: summary.netProfitIQD },
        { البند: 'المبالغ المحصلة نقداً (د.ع)', القيمة: summary.cashCollectedIQD },
        { البند: 'المبيعات الآجلة (د.ع)', القيمة: summary.creditSalesIQD },
      ],
      `redline-report-${startDate}-${endDate}.xlsx`,
      'التقرير المالي',
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-950">التقارير المالية والمحاسبية</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            تطابق كامل بين المبيعات، تكلفة البضاعة المباعة، المصروفات، والأرباح الصافية.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs font-mono" />
          <span className="text-xs text-slate-500">إلى</span>
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs font-mono" />
          <button type="button" onClick={exportCurrentExcel} className="h-10 px-4 bg-white border border-slate-300 rounded-lg text-xs font-bold flex items-center gap-1.5 hover:bg-slate-50">
            <Download className="w-4 h-4" /> تصدير Excel
          </button>
          <button type="button" onClick={() => window.print()} className="h-10 px-4 bg-slate-950 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 hover:bg-red-600">
            <Printer className="w-4 h-4" /> طباعة / PDF
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 p-1 bg-slate-200/70 rounded-lg w-fit no-print">
        {[
          { id: 'summary', label: 'الملخص المالي' },
          { id: 'by_product', label: 'الأرباح حسب المنتج' },
          { id: 'by_category', label: 'الأرباح حسب التصنيف' },
          { id: 'payments', label: 'حسب طريقة الدفع' },
          { id: 'debts', label: 'الزبائن والموردين' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setReportTab(t.id as typeof reportTab)}
            className={`px-3.5 py-2 text-xs font-bold rounded-md ${reportTab === t.id ? 'bg-white text-slate-950' : 'text-slate-600'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {reportTab === 'summary' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5 text-sm">
            <h2 className="font-bold text-slate-950 border-b border-slate-200 pb-2 mb-3">قائمة الدخل للفترة ({startDate} — {endDate})</h2>
            <Row label="عدد الفواتير" value={String(summary.invoiceCount)} />
            <Row label="إجمالي مبيعات المفرد" value={formatIQD(summary.retailSalesIQD)} />
            <Row label="إجمالي مبيعات الجملة" value={formatIQD(summary.wholesaleSalesIQD)} />
            <Row label="إجمالي الخصومات" value={`-${formatIQD(summary.discountsIQD)}`} tone="red" />
            <Row label="إجمالي المرتجعات" value={`-${formatIQD(summary.returnsTotalIQD)}`} tone="red" />
            <Row label="صافي المبيعات" value={formatIQD(summary.netSalesIQD)} bold />
            <Row label="تكلفة البضاعة المباعة (COGS)" value={`-${formatIQD(summary.cogsIQD)}`} tone="red" />
            <Row label="الربح الإجمالي" value={formatIQD(summary.grossProfitIQD)} bold tone="emerald" />
            <Row label="المصروفات التشغيلية" value={`-${formatIQD(summary.expensesIQD)}`} tone="red" />
            <div className="pt-2 border-t border-slate-300">
              <Row label="صافي الربح النهائي" value={formatIQD(summary.netProfitIQD)} bold tone={summary.netProfitIQD >= 0 ? 'emerald' : 'red'} />
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5 text-sm">
            <h2 className="font-bold text-slate-950 border-b border-slate-200 pb-2 mb-3">التدفق النقدي والمستحقات</h2>
            <Row label="المبالغ المحصلة من المبيعات" value={formatIQD(summary.cashCollectedIQD)} bold />
            <Row label="المبيعات الآجلة (ذمم غير محصلة)" value={formatIQD(summary.creditSalesIQD)} tone="red" />
            <Row label="الدفعات المستلمة من الديون" value={formatIQD(cashSummary.debtCollectionsIQD)} tone="emerald" />
            <Row label="المشتريات المدفوعة نقداً" value={formatIQD(cashSummary.cashPurchasesIQD)} />
            <Row label="دفعات الموردين النقدية" value={formatIQD(cashSummary.supplierPaymentsIQD)} />
            <Row label="الاسترجاعات النقدية" value={formatIQD(cashSummary.refundsIQD)} />
            <div className="pt-2 border-t border-slate-300">
              <Row label="صافي حركة الصندوق بالفترة" value={formatIQD(cashSummary.expectedBalanceIQD)} bold />
            </div>
          </div>
        </div>
      )}

      {reportTab === 'by_product' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-3 px-4 text-right font-bold">المنتج</th>
                <th className="py-3 px-3 text-center font-bold">الكمية المباعة</th>
                <th className="py-3 px-3 text-left font-bold">الإيرادات</th>
                <th className="py-3 px-3 text-left font-bold">التكلفة</th>
                <th className="py-3 px-4 text-left font-bold">الربح الإجمالي</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {productProfits.map((p, idx) => (
                <tr key={idx}>
                  <td className="py-2.5 px-4 font-bold">{p.name}</td>
                  <td className="py-2.5 px-3 text-center font-mono">{p.qty}</td>
                  <td className="py-2.5 px-3 text-left font-mono tabular-nums">{formatIQD(p.revenue)}</td>
                  <td className="py-2.5 px-3 text-left font-mono tabular-nums text-slate-600">{formatIQD(p.cogs)}</td>
                  <td className="py-2.5 px-4 text-left font-mono font-bold text-emerald-700 tabular-nums">{formatIQD(p.profit)}</td>
                </tr>
              ))}
              {productProfits.length === 0 && <tr><td colSpan={5} className="py-10 text-center text-slate-500">لا توجد بيانات في هذه الفترة.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {reportTab === 'by_category' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-3 px-4 text-right font-bold">التصنيف</th>
                <th className="py-3 px-3 text-center font-bold">الكمية</th>
                <th className="py-3 px-3 text-left font-bold">الإيرادات</th>
                <th className="py-3 px-4 text-left font-bold">الربح الإجمالي</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {categoryProfits.map((c, idx) => (
                <tr key={idx}>
                  <td className="py-2.5 px-4 font-bold">{c.category}</td>
                  <td className="py-2.5 px-3 text-center font-mono">{c.qty}</td>
                  <td className="py-2.5 px-3 text-left font-mono tabular-nums">{formatIQD(c.revenue)}</td>
                  <td className="py-2.5 px-4 text-left font-mono font-bold text-emerald-700 tabular-nums">{formatIQD(c.profit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {reportTab === 'payments' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-3 px-4 text-right font-bold">طريقة الدفع</th>
                <th className="py-3 px-3 text-center font-bold">عدد الفواتير</th>
                <th className="py-3 px-4 text-left font-bold">الإجمالي</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {byPaymentMethod.map((m, idx) => (
                <tr key={idx}>
                  <td className="py-2.5 px-4 font-bold">{m.method}</td>
                  <td className="py-2.5 px-3 text-center font-mono">{m.count}</td>
                  <td className="py-2.5 px-4 text-left font-mono font-bold tabular-nums">{formatIQD(m.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {reportTab === 'debts' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h3 className="font-bold text-sm mb-3">ذمم الزبائن ({formatIQD(customers.reduce((s, c) => s + Math.max(0, c.balanceIQD), 0))})</h3>
            <div className="divide-y divide-slate-100 text-xs">
              {customers.filter((c) => c.balanceIQD > 0).map((c) => (
                <div key={c.id} className="py-2 flex justify-between">
                  <span className="font-medium">{c.name}</span>
                  <span className="font-mono font-bold text-red-600 tabular-nums">{formatIQD(c.balanceIQD)}</span>
                </div>
              ))}
              {customers.filter((c) => c.balanceIQD > 0).length === 0 && <p className="text-slate-500 py-4">لا توجد ذمم على الزبائن.</p>}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h3 className="font-bold text-sm mb-3">مستحقات الموردين ({formatIQD(suppliers.reduce((s, c) => s + Math.max(0, c.balanceIQD), 0))})</h3>
            <div className="divide-y divide-slate-100 text-xs">
              {suppliers.filter((s) => s.balanceIQD > 0).map((s) => (
                <div key={s.id} className="py-2 flex justify-between">
                  <span className="font-medium">{s.name}</span>
                  <span className="font-mono font-bold text-red-600 tabular-nums">{formatIQD(s.balanceIQD)}</span>
                </div>
              ))}
              {suppliers.filter((s) => s.balanceIQD > 0).length === 0 && <p className="text-slate-500 py-4">لا توجد ديون للموردين.</p>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Row({ label, value, bold, tone }: { label: string; value: string; bold?: boolean; tone?: 'red' | 'emerald' }) {
  const color = tone === 'red' ? 'text-red-600' : tone === 'emerald' ? 'text-emerald-700' : 'text-slate-950';
  return (
    <div className={`flex justify-between ${bold ? 'font-extrabold' : 'font-normal'}`}>
      <span className="text-slate-600">{label}</span>
      <span className={`font-mono tabular-nums ${color}`}>{value}</span>
    </div>
  );
}
