import React, { useMemo, useState } from 'react';
import { AlertTriangle, ArrowLeftRight, Plus } from 'lucide-react';
import type { Product, StockMovement, StockMovementType, UserRole } from '../../types/erp';
import { formatDateTime, formatIQD, formatNumber, STOCK_MOVEMENT_LABELS } from '../../utils/formatters';
import { recordManualStockMovement, type ActorContext } from '../../firebase/erpService';
import { Modal } from '../common/Modal';

interface InventoryViewProps {
  role: UserRole;
  actor: ActorContext;
  products: Product[];
  movements: StockMovement[];
  onRefresh: () => Promise<void>;
  notify: (msg: string, type?: 'success' | 'error') => void;
}

export function InventoryView({ role, actor, products, movements, onRefresh, notify }: InventoryViewProps) {
  const [tab, setTab] = useState<'balances' | 'movements' | 'alerts'>('balances');
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedProductId, setSelectedProductId] = useState('');
  const [moveType, setMoveType] = useState<StockMovementType>('manual_in');
  const [qty, setQty] = useState(1);
  const [toLocation, setToLocation] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const canViewCost = role === 'admin';
  const activeProducts = useMemo(() => products.filter((p) => !p.archived), [products]);

  const valuation = useMemo(() => {
    let costVal = 0;
    let retailVal = 0;
    let wholesaleVal = 0;
    for (const p of activeProducts) {
      const q = Math.max(0, p.currentQty);
      costVal += q * p.unitCostIQD;
      retailVal += q * p.retailPriceIQD;
      wholesaleVal += q * p.wholesalePriceIQD;
    }
    return { costVal, retailVal, wholesaleVal };
  }, [activeProducts]);

  const alertProducts = useMemo(
    () => activeProducts.filter((p) => p.currentQty <= p.minStock),
    [activeProducts],
  );

  const handleSubmitMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProductId || !reason.trim()) {
      notify('يرجى اختيار المنتج وكتابة سبب الحركة.', 'error');
      return;
    }
    setSaving(true);
    try {
      const isNegative = moveType === 'manual_out' || moveType === 'damaged';
      const signed =
        moveType === 'transfer'
          ? 0
          : moveType === 'adjustment'
            ? Number(qty) // adjustment accepts signed delta
            : isNegative
              ? -Math.abs(Number(qty) || 0)
              : Math.abs(Number(qty) || 0);

      await recordManualStockMovement({
        productId: selectedProductId,
        type: moveType,
        qtyChange: signed,
        toLocation,
        reason,
        actor,
      });

      setModalOpen(false);
      setReason('');
      setQty(1);
      setToLocation('');
      notify('تم تسجيل حركة المخزون وتحديث الكمية بنجاح.');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'تعذر تسجيل حركة المخزون.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-950">إدارة المخزون والحركات</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            لا يتم تعديل أي كمية مباشرة إلا عبر حركة مخزنية موثقة في السجل.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setSelectedProductId(activeProducts[0]?.id || '');
            setModalOpen(true);
          }}
          className="h-11 px-5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm font-bold flex items-center gap-2 whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          تسجيل حركة مخزنية
        </button>
      </div>

      {/* Valuation Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {canViewCost && (
          <div className="bg-obsidian-950 text-white rounded-xl p-5 border border-obsidian-800">
            <div className="text-xs text-slate-400">قيمة المخزون بسعر التكلفة</div>
            <div className="text-2xl font-extrabold font-mono tabular-nums mt-1.5">
              {formatIQD(valuation.costVal)}
            </div>
          </div>
        )}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">قيمة المخزون بسعر البيع المفرد</div>
          <div className="text-2xl font-extrabold font-mono text-slate-950 tabular-nums mt-1.5">
            {formatIQD(valuation.retailVal)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">قيمة المخزون بسعر الجملة</div>
          <div className="text-2xl font-extrabold font-mono text-red-600 tabular-nums mt-1.5">
            {formatIQD(valuation.wholesaleVal)}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setTab('balances')}
          className={`px-4 py-2 text-xs font-bold rounded-md cursor-pointer ${
            tab === 'balances' ? 'bg-white text-slate-950' : 'text-slate-600'
          }`}
        >
          أرصدة المنتجات ({activeProducts.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('alerts')}
          className={`px-4 py-2 text-xs font-bold rounded-md cursor-pointer flex items-center gap-1.5 ${
            tab === 'alerts' ? 'bg-white text-slate-950' : 'text-slate-600'
          }`}
        >
          <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
          التنبيهات ({alertProducts.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('movements')}
          className={`px-4 py-2 text-xs font-bold rounded-md cursor-pointer flex items-center gap-1.5 ${
            tab === 'movements' ? 'bg-white text-slate-950' : 'text-slate-600'
          }`}
        >
          <ArrowLeftRight className="w-3.5 h-3.5" />
          سجل الحركات ({movements.length})
        </button>
      </div>

      {tab !== 'movements' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <th className="py-3 px-4 text-right font-bold">المنتج</th>
                  <th className="py-3 px-3 text-center font-bold">المتوفر</th>
                  <th className="py-3 px-3 text-center font-bold">المشتراة</th>
                  <th className="py-3 px-3 text-center font-bold">المباعة</th>
                  <th className="py-3 px-3 text-center font-bold">المرتجعة</th>
                  <th className="py-3 px-3 text-center font-bold">الحد الأدنى</th>
                  <th className="py-3 px-3 text-right font-bold">الموقع</th>
                  {canViewCost && <th className="py-3 px-4 text-left font-bold">قيمة التكلفة</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(tab === 'alerts' ? alertProducts : activeProducts).map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900">{p.nameAr}</div>
                      <div className="text-[11px] font-mono text-slate-400">{p.sku}</div>
                    </td>
                    <td className="py-3 px-3 text-center font-mono font-bold tabular-nums">
                      <span
                        className={
                          p.currentQty <= 0
                            ? 'text-red-600'
                            : p.currentQty <= p.minStock
                              ? 'text-amber-600'
                              : 'text-slate-950'
                        }
                      >
                        {formatNumber(p.currentQty)}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-center font-mono text-xs tabular-nums text-slate-600">
                      {formatNumber(p.totalPurchased || 0)}
                    </td>
                    <td className="py-3 px-3 text-center font-mono text-xs tabular-nums text-slate-600">
                      {formatNumber(p.totalSold || 0)}
                    </td>
                    <td className="py-3 px-3 text-center font-mono text-xs tabular-nums text-slate-600">
                      {formatNumber(p.totalReturned || 0)}
                    </td>
                    <td className="py-3 px-3 text-center font-mono text-xs tabular-nums text-slate-500">
                      {formatNumber(p.minStock)}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600">{p.storageLocation || '—'}</td>
                    {canViewCost && (
                      <td className="py-3 px-4 text-left font-mono text-xs font-semibold tabular-nums">
                        {formatIQD(Math.max(0, p.currentQty) * p.unitCostIQD)}
                      </td>
                    )}
                  </tr>
                ))}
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
                  <th className="py-3 px-4 text-right font-bold">التاريخ والوقت</th>
                  <th className="py-3 px-3 text-right font-bold">المنتج</th>
                  <th className="py-3 px-3 text-right font-bold">نوع الحركة</th>
                  <th className="py-3 px-3 text-center font-bold">التغير</th>
                  <th className="py-3 px-3 text-center font-bold">الرصيد</th>
                  <th className="py-3 px-3 text-right font-bold">السبب / المرجع</th>
                  <th className="py-3 px-4 text-right font-bold">المستخدم</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {movements.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">
                      لا توجد حركات مخزنية مسجلة بعد.
                    </td>
                  </tr>
                ) : (
                  movements.map((m) => (
                    <tr key={m.id}>
                      <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">{formatDateTime(m.createdAt)}</td>
                      <td className="py-2.5 px-3 font-bold text-slate-900">{m.productName}</td>
                      <td className="py-2.5 px-3 text-slate-700">{STOCK_MOVEMENT_LABELS[m.type]}</td>
                      <td
                        className={`py-2.5 px-3 text-center font-mono font-bold tabular-nums ${
                          m.qtyChange > 0
                            ? 'text-emerald-700'
                            : m.qtyChange < 0
                              ? 'text-red-600'
                              : 'text-slate-500'
                        }`}
                      >
                        {m.qtyChange > 0 ? `+${m.qtyChange}` : m.qtyChange}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono tabular-nums text-slate-700">
                        {m.previousQty} ← {m.newQty}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">{m.reason}</td>
                      <td className="py-2.5 px-4 text-slate-600">{m.createdByName}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="تسجيل حركة مخزنية موثقة" size="md">
        <form onSubmit={handleSubmitMovement} className="space-y-4">
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-700">المنتج *</span>
            <select
              required
              value={selectedProductId}
              onChange={(e) => setSelectedProductId(e.target.value)}
              className="w-full h-11 px-3 rounded-lg border border-slate-300 bg-white text-sm"
            >
              {activeProducts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nameAr} (المتوفر: {p.currentQty})
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-700">نوع الحركة *</span>
            <select
              value={moveType}
              onChange={(e) => setMoveType(e.target.value as StockMovementType)}
              className="w-full h-11 px-3 rounded-lg border border-slate-300 bg-white text-sm"
            >
              <option value="manual_in">إدخال بضاعة جديدة</option>
              <option value="manual_out">إخراج بضاعة</option>
              <option value="adjustment">تسوية جرد (موجب أو سالب)</option>
              <option value="damaged">تسجيل تالف</option>
              <option value="transfer">نقل بين مواقع التخزين</option>
            </select>
          </label>

          {moveType === 'transfer' ? (
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700">الموقع الجديد *</span>
              <input
                required
                value={toLocation}
                onChange={(e) => setToLocation(e.target.value)}
                placeholder="مثال: رف B3 - المعرض"
                className="w-full h-11 px-3 rounded-lg border border-slate-300 text-sm"
              />
            </label>
          ) : (
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700">
                {moveType === 'adjustment' ? 'الفرق في الكمية (مثال: -2 أو +3) *' : 'الكمية *'}
              </span>
              <input
                required
                type="number"
                value={qty}
                onChange={(e) => setQty(Number(e.target.value))}
                className="w-full h-11 px-3 rounded-lg border border-slate-300 font-mono text-sm"
              />
            </label>
          )}

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-700">السبب / ملاحظات *</span>
            <input
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="مثال: مطابقة الجرد الشهري / تلف أثناء النقل"
              className="w-full h-11 px-3 rounded-lg border border-slate-300 text-sm"
            />
          </label>

          <button
            type="submit"
            disabled={saving}
            className="w-full h-11 bg-slate-950 hover:bg-red-600 text-white rounded-lg font-bold text-sm disabled:opacity-60"
          >
            {saving ? 'جارٍ التسجيل...' : 'توثيق وتحديث المخزون'}
          </button>
        </form>
      </Modal>
    </div>
  );
}
