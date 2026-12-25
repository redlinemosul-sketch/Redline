import React, { useMemo, useState } from 'react';
import { Plus, Printer, Trash2 } from 'lucide-react';
import type { Currency, Product, Purchase, Supplier } from '../../types/erp';
import { calculatePurchaseLandedCosts } from '../../utils/erpCalculations';
import { formatDateTime, formatIQD, formatUSD, PAYMENT_METHOD_LABELS } from '../../utils/formatters';
import { confirmPurchaseTransaction, type ActorContext } from '../../firebase/erpService';
import { Modal } from '../common/Modal';

interface PurchaseLineDraft {
  productId: string;
  productName: string;
  barcode?: string;
  qty: number;
  unitPriceForeign: number;
}

interface PurchasesViewProps {
  actor: ActorContext;
  products: Product[];
  suppliers: Supplier[];
  purchases: Purchase[];
  currentExchangeRate: number;
  onRefresh: () => Promise<void>;
  notify: (msg: string, type?: 'success' | 'error') => void;
}

export function PurchasesView({
  actor,
  products,
  suppliers,
  purchases,
  currentExchangeRate,
  onRefresh,
  notify,
}: PurchasesViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [supplierId, setSupplierId] = useState('');
  const [currency, setCurrency] = useState<Currency>('USD');
  const [exchangeRate, setExchangeRate] = useState(currentExchangeRate);
  const [discountIQD, setDiscountIQD] = useState(0);
  const [shippingIQD, setShippingIQD] = useState(0);
  const [customsIQD, setCustomsIQD] = useState(0);
  const [otherFeesIQD, setOtherFeesIQD] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'transfer' | 'credit'>('cash');
  const [paidIQD, setPaidIQD] = useState(0);
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<PurchaseLineDraft[]>([]);
  const [pickProductId, setPickProductId] = useState('');
  const [saving, setSaving] = useState(false);
  const [viewPurchase, setViewPurchase] = useState<Purchase | null>(null);

  const activeProducts = useMemo(() => products.filter((p) => !p.archived), [products]);

  const landed = useMemo(
    () =>
      calculatePurchaseLandedCosts({
        lines,
        currency,
        exchangeRate,
        discountIQD,
        shippingIQD,
        customsIQD,
        otherFeesIQD,
      }),
    [lines, currency, exchangeRate, discountIQD, shippingIQD, customsIQD, otherFeesIQD],
  );

  const addLine = () => {
    const prod = activeProducts.find((p) => p.id === (pickProductId || activeProducts[0]?.id));
    if (!prod) return;
    if (lines.some((l) => l.productId === prod.id)) return;
    setLines([
      ...lines,
      {
        productId: prod.id,
        productName: prod.nameAr,
        barcode: prod.barcode,
        qty: 1,
        unitPriceForeign: currency === 'USD' ? Number((prod.unitCostIQD / Math.max(1, exchangeRate)).toFixed(2)) : prod.unitCostIQD,
      },
    ]);
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplierId || lines.length === 0) {
      notify('يرجى اختيار المورد وإضافة منتج واحد على الأقل.', 'error');
      return;
    }
    setSaving(true);
    try {
      const effectivePaid = paymentMethod === 'credit' ? Math.min(landed.totalIQD, paidIQD) : landed.totalIQD;
      await confirmPurchaseTransaction({
        supplierId,
        currency,
        exchangeRate,
        lines,
        discountIQD,
        shippingIQD,
        customsIQD,
        otherFeesIQD,
        paidIQD: effectivePaid,
        paymentMethod,
        notes,
        actor,
      });
      setModalOpen(false);
      setLines([]);
      setDiscountIQD(0);
      setShippingIQD(0);
      setCustomsIQD(0);
      setOtherFeesIQD(0);
      setPaidIQD(0);
      setNotes('');
      notify('تم اعتماد فاتورة الشراء وتحديث المخزون والتكلفة المرجحة بنجاح.');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'تعذر اعتماد فاتورة الشراء.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-950">إدارة المشتريات</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            تُسجل كل فاتورة بسعر صرف مستقل ومصاريف شحن موزعة على التكلفة الفعلية للوحدة.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setExchangeRate(currentExchangeRate);
            setSupplierId(suppliers[0]?.id || '');
            setPickProductId(activeProducts[0]?.id || '');
            setModalOpen(true);
          }}
          className="h-11 px-5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm font-bold flex items-center gap-2 whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          فاتورة شراء جديدة
        </button>
      </div>

      {/* Purchases Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <th className="py-3 px-4 text-right font-bold">رقم الفاتورة</th>
                <th className="py-3 px-3 text-right font-bold">المورد</th>
                <th className="py-3 px-3 text-center font-bold">العملة / الصرف</th>
                <th className="py-3 px-3 text-left font-bold">الإجمالي (د.ع)</th>
                <th className="py-3 px-3 text-left font-bold">المدفوع</th>
                <th className="py-3 px-3 text-left font-bold">المتبقي</th>
                <th className="py-3 px-3 text-right font-bold">التاريخ</th>
                <th className="py-3 px-4 text-left font-bold">عرض</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {purchases.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-500 text-sm">
                    لا توجد فواتير شراء مسجلة بعد.
                  </td>
                </tr>
              ) : (
                purchases.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono font-bold text-slate-950">{p.invoiceNumber}</td>
                    <td className="py-3 px-3 font-medium text-slate-800">{p.supplierName}</td>
                    <td className="py-3 px-3 text-center font-mono text-xs text-slate-600">
                      {p.currency} @ {p.exchangeRateUsed.toLocaleString('en-US')}
                    </td>
                    <td className="py-3 px-3 text-left font-mono font-bold tabular-nums">{formatIQD(p.totalIQD)}</td>
                    <td className="py-3 px-3 text-left font-mono text-xs text-emerald-700 tabular-nums">{formatIQD(p.paidIQD)}</td>
                    <td className="py-3 px-3 text-left font-mono text-xs text-red-600 tabular-nums font-bold">{formatIQD(p.remainingIQD)}</td>
                    <td className="py-3 px-3 text-xs text-slate-500">{formatDateTime(p.createdAt)}</td>
                    <td className="py-3 px-4 text-left">
                      <button
                        type="button"
                        onClick={() => setViewPurchase(p)}
                        className="text-xs font-bold text-red-600 hover:underline"
                      >
                        تفاصيل / طباعة
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Purchase Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="تسجيل فاتورة شراء جديدة"
        subtitle="سيتم تحديث المخزون ومتوسط التكلفة المرجح تلقائياً عند الاعتماد."
        size="xl"
      >
        <form onSubmit={handleConfirm} className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700">المورد *</span>
              <select
                required
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs"
              >
                <option value="">اختر المورد</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700">عملة الشراء</span>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as Currency)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs"
              >
                <option value="USD">دولار أمريكي (USD)</option>
                <option value="IQD">دينار عراقي (IQD)</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700">سعر صرف الفاتورة (IQD / USD)</span>
              <input
                type="number"
                min={1}
                value={exchangeRate}
                onChange={(e) => setExchangeRate(Number(e.target.value) || 1500)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 font-mono text-xs"
              />
            </label>
          </div>

          {/* Add Product Line */}
          <div className="flex gap-2 items-end bg-slate-50 p-3 rounded-xl border border-slate-200">
            <label className="flex-1 space-y-1">
              <span className="text-xs font-semibold text-slate-700">إضافة منتج للفاتورة</span>
              <select
                value={pickProductId}
                onChange={(e) => setPickProductId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs"
              >
                {activeProducts.map((p) => (
                  <option key={p.id} value={p.id}>{p.nameAr} ({p.sku})</option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={addLine}
              className="h-10 px-5 bg-slate-950 text-white rounded-lg text-xs font-bold hover:bg-red-600 whitespace-nowrap"
            >
              إضافة صنف
            </button>
          </div>

          {lines.length > 0 && (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2.5 px-3 text-right">المنتج</th>
                    <th className="py-2.5 px-2 text-center w-24">الكمية</th>
                    <th className="py-2.5 px-2 text-center w-28">سعر الوحدة ({currency})</th>
                    <th className="py-2.5 px-2 text-left">التكلفة الفعلية/قطعة</th>
                    <th className="py-2.5 px-2 text-left">المجموع (د.ع)</th>
                    <th className="py-2.5 px-2 w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lines.map((l, idx) => {
                    const calcItem = landed.items[idx];
                    return (
                      <tr key={l.productId}>
                        <td className="py-2 px-3 font-bold">{l.productName}</td>
                        <td className="py-2 px-2">
                          <input
                            type="number"
                            min={1}
                            value={l.qty}
                            onChange={(e) => {
                              const copy = [...lines];
                              copy[idx] = { ...copy[idx], qty: Math.max(1, Number(e.target.value) || 1) };
                              setLines(copy);
                            }}
                            className="w-full h-8 px-2 border border-slate-300 rounded text-center font-mono"
                          />
                        </td>
                        <td className="py-2 px-2">
                          <input
                            type="number"
                            step="0.01"
                            min={0}
                            value={l.unitPriceForeign}
                            onChange={(e) => {
                              const copy = [...lines];
                              copy[idx] = { ...copy[idx], unitPriceForeign: Math.max(0, Number(e.target.value) || 0) };
                              setLines(copy);
                            }}
                            className="w-full h-8 px-2 border border-slate-300 rounded text-center font-mono"
                          />
                        </td>
                        <td className="py-2 px-2 text-left font-mono font-semibold text-emerald-700 tabular-nums">
                          {formatIQD(calcItem?.finalUnitCostIQD)}
                        </td>
                        <td className="py-2 px-2 text-left font-mono font-bold tabular-nums">
                          {formatIQD(calcItem?.lineTotalIQD)}
                        </td>
                        <td className="py-2 px-2 text-center">
                          <button
                            type="button"
                            onClick={() => setLines(lines.filter((x) => x.productId !== l.productId))}
                            className="text-red-500"
                            aria-label="حذف"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Extra Landed Costs */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 border-t border-slate-200 pt-4">
            <label className="space-y-1">
              <span className="text-xs font-semibold text-slate-700">شحن ونقل (د.ع)</span>
              <input
                type="number"
                min={0}
                value={shippingIQD}
                onChange={(e) => setShippingIQD(Number(e.target.value) || 0)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 font-mono text-xs"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold text-slate-700">جمارك (د.ع)</span>
              <input
                type="number"
                min={0}
                value={customsIQD}
                onChange={(e) => setCustomsIQD(Number(e.target.value) || 0)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 font-mono text-xs"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold text-slate-700">مصاريف أخرى (د.ع)</span>
              <input
                type="number"
                min={0}
                value={otherFeesIQD}
                onChange={(e) => setOtherFeesIQD(Number(e.target.value) || 0)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 font-mono text-xs"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold text-slate-700">خصم الفاتورة (د.ع)</span>
              <input
                type="number"
                min={0}
                value={discountIQD}
                onChange={(e) => setDiscountIQD(Number(e.target.value) || 0)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 font-mono text-xs"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 border-t border-slate-200 pt-4">
            <label className="space-y-1">
              <span className="text-xs font-semibold text-slate-700">طريقة الدفع</span>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as 'cash' | 'transfer' | 'credit')}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs"
              >
                <option value="cash">نقداً (يُخصم من الصندوق)</option>
                <option value="transfer">تحويل</option>
                <option value="credit">آجل (ذمة على المتجر)</option>
              </select>
            </label>
            {paymentMethod === 'credit' && (
              <label className="space-y-1">
                <span className="text-xs font-semibold text-slate-700">المدفوع حالياً (د.ع)</span>
                <input
                  type="number"
                  min={0}
                  max={landed.totalIQD}
                  value={paidIQD}
                  onChange={(e) => setPaidIQD(Number(e.target.value) || 0)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 font-mono text-xs"
                />
              </label>
            )}
            <div className="bg-obsidian-950 text-white rounded-xl p-3 flex flex-col justify-center">
              <div className="text-[11px] text-slate-400">
                الإجمالي بالدينار {currency === 'USD' ? `(${formatUSD(landed.subtotalForeign)})` : ''}
              </div>
              <div className="text-xl font-extrabold font-mono text-red-500 tabular-nums">
                {formatIQD(landed.totalIQD)}
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-5 h-11 rounded-lg border border-slate-300 text-sm font-semibold"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={saving || lines.length === 0}
              className="px-6 h-11 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-bold disabled:opacity-60"
            >
              {saving ? 'جارٍ الاعتماد...' : 'اعتماد الفاتورة وإدخال المخزون'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(viewPurchase)}
        onClose={() => setViewPurchase(null)}
        title={`تفاصيل فاتورة شراء: ${viewPurchase?.invoiceNumber || ''}`}
        size="lg"
      >
        {viewPurchase && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-slate-50 p-4 rounded-xl border border-slate-200">
              <div><span className="text-slate-500 block">المورد</span><strong>{viewPurchase.supplierName}</strong></div>
              <div><span className="text-slate-500 block">سعر الصرف المحفوظ</span><strong className="font-mono">{viewPurchase.exchangeRateUsed.toLocaleString('en-US')} د.ع</strong></div>
              <div><span className="text-slate-500 block">طريقة الدفع</span><strong>{PAYMENT_METHOD_LABELS[viewPurchase.paymentMethod]}</strong></div>
              <div><span className="text-slate-500 block">الإجمالي</span><strong className="font-mono text-red-600">{formatIQD(viewPurchase.totalIQD)}</strong></div>
            </div>
            <table className="w-full text-xs border border-slate-200 rounded-lg overflow-hidden">
              <thead className="bg-slate-50">
                <tr>
                  <th className="py-2 px-3 text-right">المنتج</th>
                  <th className="py-2 px-2 text-center">الكمية</th>
                  <th className="py-2 px-2 text-left">التكلفة النهائية</th>
                  <th className="py-2 px-3 text-left">الإجمالي</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {viewPurchase.items.map((i, idx) => (
                  <tr key={idx}>
                    <td className="py-2 px-3 font-medium">{i.productName}</td>
                    <td className="py-2 px-2 text-center font-mono">{i.qty}</td>
                    <td className="py-2 px-2 text-left font-mono">{formatIQD(i.finalUnitCostIQD)}</td>
                    <td className="py-2 px-3 text-left font-mono font-bold">{formatIQD(i.lineTotalIQD)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <button
              type="button"
              onClick={() => window.print()}
              className="w-full h-11 bg-slate-950 text-white rounded-lg font-bold text-sm flex items-center justify-center gap-2 no-print"
            >
              <Printer className="w-4 h-4" /> طباعة فاتورة الشراء
            </button>
          </div>
        )}
      </Modal>
    </div>
  );
}
