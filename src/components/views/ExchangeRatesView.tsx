import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, DollarSign } from 'lucide-react';
import type { ExchangeRateRecord, Purchase } from '../../types/erp';
import { convertToIQD } from '../../utils/erpCalculations';
import { formatDateTime, formatIQD, formatNumber, formatUSD } from '../../utils/formatters';
import { updateExchangeRate, type ActorContext } from '../../firebase/erpService';

interface ExchangeRatesViewProps {
  actor: ActorContext;
  isAdmin: boolean;
  currentRate: number;
  rates: ExchangeRateRecord[];
  purchases: Purchase[];
  onRefresh: () => Promise<void>;
  notify: (msg: string, type?: 'success' | 'error') => void;
}

export function ExchangeRatesView({
  actor,
  isAdmin,
  currentRate,
  rates,
  purchases,
  onRefresh,
  notify,
}: ExchangeRatesViewProps) {
  const [newRate, setNewRate] = useState(currentRate);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [calcUSD, setCalcUSD] = useState(10);

  const usdPurchasesSummary = useMemo(() => {
    const usdOnly = purchases.filter((p) => p.currency === 'USD');
    const totalUSD = usdOnly.reduce((s, p) => s + (p.subtotalForeign || 0), 0);
    const totalIQD = usdOnly.reduce((s, p) => s + p.subtotalIQD, 0);
    return { count: usdOnly.length, totalUSD, totalIQD };
  }, [purchases]);

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newRate <= 0) return;
    setSaving(true);
    try {
      await updateExchangeRate(newRate, notes, actor);
      setNotes('');
      notify(`تم تحديث سعر الصرف الافتراضي إلى ${formatNumber(newRate)} د.ع. المشتريات القديمة لم تتأثر.`);
      await onRefresh();
    } catch {
      notify('تعذر تحديث سعر الصرف.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-950">سعر صرف العملات</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          العملة الأساسية: الدينار العراقي IQD · العملة الثانوية: الدولار الأمريكي USD. تغيير السعر لا يؤثر إطلاقاً على تكاليف الفواتير القديمة.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="bg-obsidian-950 text-white rounded-xl p-6 border border-obsidian-800 space-y-2">
          <div className="text-xs text-slate-400 flex items-center gap-1.5">
            <DollarSign className="w-4 h-4 text-red-500" />
            سعر الصرف الافتراضي الحالي
          </div>
          <div className="text-3xl font-extrabold font-mono tabular-nums text-white">
            1 USD = {formatNumber(currentRate)} <span className="text-base font-normal text-slate-400">د.ع</span>
          </div>
          <p className="text-xs text-slate-400 pt-1">
            مثال: 10 دولارات = <span className="font-mono text-white font-semibold">{formatIQD(convertToIQD(10, 'USD', currentRate))}</span>
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2">
          <div className="text-xs text-slate-500">إجمالي المشتريات المسجلة بالدولار</div>
          <div className="text-2xl font-extrabold font-mono tabular-nums text-slate-950">
            {formatUSD(usdPurchasesSummary.totalUSD)}
          </div>
          <div className="text-xs text-slate-500">
            المعادل التاريخي المحفوظ: <span className="font-mono font-bold text-slate-800">{formatIQD(usdPurchasesSummary.totalIQD)}</span> ({usdPurchasesSummary.count} فاتورة)
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
            <ArrowLeftRight className="w-4 h-4 text-red-600" /> حاسبة التحويل السريع
          </div>
          <div className="flex items-center gap-2">
            <input
              type="number"
              step="0.01"
              min={0}
              value={calcUSD}
              onChange={(e) => setCalcUSD(Number(e.target.value) || 0)}
              dir="ltr"
              className="w-28 h-10 px-3 rounded-lg border border-slate-300 font-mono text-sm"
            />
            <span className="text-xs font-bold text-slate-500">USD =</span>
            <span className="font-mono font-extrabold text-red-600 text-base tabular-nums">
              {formatIQD(convertToIQD(calcUSD, 'USD', currentRate))}
            </span>
          </div>
        </div>
      </div>

      {isAdmin && (
        <form onSubmit={handleUpdate} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h2 className="text-base font-bold text-slate-950">تحديث سعر الصرف اليومي</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              required
              type="number"
              min={1}
              value={newRate}
              onChange={(e) => setNewRate(Number(e.target.value) || 0)}
              placeholder="مثال: 1500"
              className="h-11 px-4 rounded-lg border border-slate-300 font-mono text-sm"
            />
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="ملاحظة (مثال: سعر سوق الموصل الصباحي)"
              className="h-11 px-4 rounded-lg border border-slate-300 text-sm"
            />
            <button
              type="submit"
              disabled={saving}
              className="h-11 bg-red-600 hover:bg-red-700 text-white rounded-lg font-bold text-sm disabled:opacity-60"
            >
              {saving ? 'جارٍ الحفظ...' : 'اعتماد وحفظ السعر الجديد'}
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 font-bold text-sm text-slate-950">
          السجل التاريخي لأسعار الصرف
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="py-3 px-4 text-right font-bold">التاريخ والوقت</th>
                <th className="py-3 px-3 text-center font-bold">السعر (IQD / 1 USD)</th>
                <th className="py-3 px-3 text-right font-bold">ملاحظات</th>
                <th className="py-3 px-4 text-right font-bold">تم التحديث بواسطة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rates.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-slate-500">لا توجد سجلات سابقة.</td>
                </tr>
              ) : (
                rates.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2.5 px-4 text-slate-600">{formatDateTime(r.createdAt)}</td>
                    <td className="py-2.5 px-3 text-center font-mono font-bold text-slate-950 tabular-nums">
                      {formatNumber(r.rate)} د.ع
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">{r.notes || '—'}</td>
                    <td className="py-2.5 px-4 text-slate-600">{r.setByName}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
