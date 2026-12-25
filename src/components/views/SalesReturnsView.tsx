import React, { useMemo, useState } from 'react';
import { Printer, RotateCcw, Search } from 'lucide-react';
import type { Sale, SaleReturn, StoreSettings, UserRole } from '../../types/erp';
import { formatDateTime, formatIQD, PAYMENT_METHOD_LABELS } from '../../utils/formatters';
import { confirmSaleReturnTransaction, type ActorContext } from '../../firebase/erpService';
import { InvoicePrintModal } from '../common/InvoicePrintModal';
import { Modal } from '../common/Modal';

interface SalesReturnsViewProps {
  role: UserRole;
  actor: ActorContext;
  sales: Sale[];
  returns: SaleReturn[];
  settings: StoreSettings | null;
  onRefresh: () => Promise<void>;
  notify: (msg: string, type?: 'success' | 'error') => void;
}

export function SalesReturnsView({
  role,
  actor,
  sales,
  returns,
  settings,
  onRefresh,
  notify,
}: SalesReturnsViewProps) {
  const [tab, setTab] = useState<'sales' | 'returns'>('sales');
  const [search, setSearch] = useState('');
  const [printSale, setPrintSale] = useState<Sale | null>(null);
  const [returnSale, setReturnSale] = useState<Sale | null>(null);
  const [returnQtyMap, setReturnQtyMap] = useState<Record<string, number>>({});
  const [conditionMap, setConditionMap] = useState<Record<string, 'good' | 'damaged'>>({});
  const [refundMethod, setRefundMethod] = useState<'cash' | 'credit_balance' | 'transfer'>('cash');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const canViewProfit = role === 'admin';

  const filteredSales = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sales;
    return sales.filter(
      (s) =>
        s.invoiceNumber.toLowerCase().includes(q) ||
        s.customerName.toLowerCase().includes(q),
    );
  }, [sales, search]);

  const openReturn = (sale: Sale) => {
    setReturnSale(sale);
    const qtyInit: Record<string, number> = {};
    const condInit: Record<string, 'good' | 'damaged'> = {};
    sale.items.forEach((i) => {
      qtyInit[i.productId] = 0;
      condInit[i.productId] = 'good';
    });
    setReturnQtyMap(qtyInit);
    setConditionMap(condInit);
    setRefundMethod(sale.paymentMethod === 'credit' ? 'credit_balance' : 'cash');
    setReason('');
  };

  const handleConfirmReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnSale || !reason.trim()) {
      notify('يرجى تحديد سبب الإرجاع.', 'error');
      return;
    }
    const lines = Object.entries(returnQtyMap)
      .filter(([, q]) => q > 0)
      .map(([productId, qty]) => ({
        productId,
        qty,
        condition: conditionMap[productId] || 'good',
      }));
    if (lines.length === 0) {
      notify('اختر كمية واحد على الأقل للإرجاع.', 'error');
      return;
    }
    setSaving(true);
    try {
      await confirmSaleReturnTransaction({
        sale: returnSale,
        returnLines: lines,
        refundMethod,
        reason,
        actor,
      });
      setReturnSale(null);
      notify('تم تسجيل المرتجع وتعديل المخزون والأرباح بنجاح دون حذف الفاتورة الأصلية.');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'تعذر تسجيل المرتجع.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-950">سجل المبيعات والمرتجعات</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          تبقى جميع الفواتير محفوظة بالكامل حتى بعد الإرجاع مع ربط سجل المرتجعات بالتقارير والمخزون.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setTab('sales')}
            className={`px-4 py-2 text-xs font-bold rounded-md cursor-pointer ${
              tab === 'sales' ? 'bg-white text-slate-950' : 'text-slate-600'
            }`}
          >
            فواتير المبيعات ({sales.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('returns')}
            className={`px-4 py-2 text-xs font-bold rounded-md cursor-pointer ${
              tab === 'returns' ? 'bg-white text-slate-950' : 'text-slate-600'
            }`}
          >
            سجل المرتجعات ({returns.length})
          </button>
        </div>

        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث برقم الفاتورة أو اسم الزبون..."
            className="w-full h-10 pr-9 pl-3 rounded-lg border border-slate-300 bg-white text-xs"
          />
        </div>
      </div>

      {tab === 'sales' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <th className="py-3 px-4 text-right font-bold">رقم الفاتورة</th>
                  <th className="py-3 px-3 text-right font-bold">الزبون</th>
                  <th className="py-3 px-3 text-right font-bold">النوع / الدفع</th>
                  <th className="py-3 px-3 text-left font-bold">الإجمالي</th>
                  {canViewProfit && <th className="py-3 px-3 text-left font-bold">الربح</th>}
                  <th className="py-3 px-3 text-center font-bold">الحالة</th>
                  <th className="py-3 px-4 text-left font-bold">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSales.length === 0 ? (
                  <tr>
                    <td colSpan={canViewProfit ? 7 : 6} className="py-12 text-center text-slate-500">لا توجد فواتير مطابقة.</td>
                  </tr>
                ) : (
                  filteredSales.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <div className="font-mono font-bold text-slate-950">{s.invoiceNumber}</div>
                        <div className="text-[11px] text-slate-400">{s.saleDate}</div>
                      </td>
                      <td className="py-3 px-3 font-medium text-slate-800">{s.customerName}</td>
                      <td className="py-3 px-3 text-xs text-slate-600">
                        {s.saleType === 'wholesale' ? 'جملة' : 'مفرد'} · {PAYMENT_METHOD_LABELS[s.paymentMethod]}
                      </td>
                      <td className="py-3 px-3 text-left font-mono font-bold tabular-nums">{formatIQD(s.totalIQD)}</td>
                      {canViewProfit && (
                        <td className="py-3 px-3 text-left font-mono text-xs font-bold text-emerald-700 tabular-nums">
                          {formatIQD(s.grossProfitIQD)}
                        </td>
                      )}
                      <td className="py-3 px-3 text-center text-xs font-semibold">
                        <span
                          className={
                            s.status === 'returned'
                              ? 'text-red-600'
                              : s.status === 'partial_return'
                                ? 'text-amber-600'
                                : 'text-emerald-700'
                          }
                        >
                          {s.status === 'returned'
                            ? 'مرتجع بالكامل'
                            : s.status === 'partial_return'
                              ? 'مرتجع جزئي'
                              : 'مكتمل'}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setPrintSale(s)}
                            className="p-2 rounded-lg text-slate-600 hover:bg-slate-200"
                            title="طباعة"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                          {s.status !== 'returned' && s.status !== 'cancelled' && (
                            <button
                              type="button"
                              onClick={() => openReturn(s)}
                              className="px-2.5 py-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 text-xs font-bold flex items-center gap-1"
                            >
                              <RotateCcw className="w-3.5 h-3.5" /> إرجاع
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-3 px-4 text-right font-bold">رقم المرتجع</th>
                  <th className="py-3 px-3 text-right font-bold">الفاتورة الأصلية</th>
                  <th className="py-3 px-3 text-right font-bold">الزبون</th>
                  <th className="py-3 px-3 text-left font-bold">المبلغ المسترجع</th>
                  <th className="py-3 px-3 text-right font-bold">طريقة الإرجاع</th>
                  <th className="py-3 px-3 text-right font-bold">السبب</th>
                  <th className="py-3 px-4 text-right font-bold">التاريخ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {returns.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">لا توجد مرتجعات مسجلة.</td>
                  </tr>
                ) : (
                  returns.map((r) => (
                    <tr key={r.id}>
                      <td className="py-3 px-4 font-mono font-bold text-red-600">{r.returnNumber}</td>
                      <td className="py-3 px-3 font-mono">{r.saleInvoiceNumber}</td>
                      <td className="py-3 px-3 font-medium">{r.customerName}</td>
                      <td className="py-3 px-3 text-left font-mono font-bold tabular-nums">{formatIQD(r.refundTotalIQD)}</td>
                      <td className="py-3 px-3">{PAYMENT_METHOD_LABELS[r.refundMethod]}</td>
                      <td className="py-3 px-3 text-slate-600">{r.reason}</td>
                      <td className="py-3 px-4 text-slate-500">{formatDateTime(r.createdAt)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <InvoicePrintModal
        open={Boolean(printSale)}
        onClose={() => setPrintSale(null)}
        sale={printSale}
        settings={settings}
      />

      <Modal
        open={Boolean(returnSale)}
        onClose={() => setReturnSale(null)}
        title={`إرجاع من الفاتورة: ${returnSale?.invoiceNumber || ''}`}
        size="lg"
      >
        {returnSale && (
          <form onSubmit={handleConfirmReturn} className="space-y-4">
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {returnSale.items.map((item) => (
                <div key={item.productId} className="p-3 grid grid-cols-1 sm:grid-cols-12 gap-3 items-center text-xs">
                  <div className="sm:col-span-5">
                    <div className="font-bold text-slate-900">{item.productName}</div>
                    <div className="text-slate-500 font-mono">مباع: {item.qty} · {formatIQD(item.unitPriceIQD)}</div>
                  </div>
                  <div className="sm:col-span-3">
                    <input
                      type="number"
                      min={0}
                      max={item.qty}
                      value={returnQtyMap[item.productId] || 0}
                      onChange={(e) =>
                        setReturnQtyMap({
                          ...returnQtyMap,
                          [item.productId]: Math.max(0, Math.min(item.qty, Number(e.target.value) || 0)),
                        })
                      }
                      className="w-full h-9 px-2 border border-slate-300 rounded font-mono text-center"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <select
                      value={conditionMap[item.productId] || 'good'}
                      onChange={(e) =>
                        setConditionMap({
                          ...conditionMap,
                          [item.productId]: e.target.value as 'good' | 'damaged',
                        })
                      }
                      className="w-full h-9 px-2 border border-slate-300 rounded bg-white"
                    >
                      <option value="good">صالح (يُعاد للمخزون)</option>
                      <option value="damaged">تالف (لا يُعاد للمخزون)</option>
                    </select>
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                value={refundMethod}
                onChange={(e) => setRefundMethod(e.target.value as 'cash' | 'credit_balance' | 'transfer')}
                className="h-11 px-3 rounded-lg border border-slate-300 bg-white text-sm"
              >
                <option value="cash">استرجاع نقدي من الصندوق</option>
                <option value="credit_balance">خصم من ذمة الزبون</option>
                <option value="transfer">تحويل</option>
              </select>
              <input
                required
                placeholder="سبب الإرجاع *"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="h-11 px-3 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full h-11 bg-red-600 text-white rounded-lg font-bold text-sm hover:bg-red-700 disabled:opacity-60"
            >
              {saving ? 'جارٍ المعالجة...' : 'اعتماد المرتجع وتحديث الأرصدة'}
            </button>
          </form>
        )}
      </Modal>
    </div>
  );
}
