import React, { useState } from 'react';
import { Download, Save } from 'lucide-react';
import type { StoreSettings } from '../../types/erp';
import { saveSettings, type ActorContext } from '../../firebase/erpService';

interface SettingsViewProps {
  actor: ActorContext;
  settings: StoreSettings | null;
  backupPayload: Record<string, unknown>;
  onRefresh: () => Promise<void>;
  notify: (msg: string, type?: 'success' | 'error') => void;
}

export function SettingsView({ actor, settings, backupPayload, onRefresh, notify }: SettingsViewProps) {
  const [form, setForm] = useState<Omit<StoreSettings, 'updatedAt'>>({
    storeName: settings?.storeName || 'RED LINE',
    phone: settings?.phone || '',
    address: settings?.address || 'الموصل - العراق',
    baseCurrency: 'IQD',
    secondaryCurrency: 'USD',
    defaultExchangeRate: settings?.defaultExchangeRate || 1500,
    costingMethod: 'moving_weighted_average',
    defaultMinStock: settings?.defaultMinStock ?? 5,
    invoiceHeaderNote: settings?.invoiceHeaderNote || 'إكسسوارات السيارات ومنتجات العناية والتنظيف',
    invoiceFooterNote: settings?.invoiceFooterNote || 'شكراً لتسوقكم من RED LINE — نعتز بثقتكم',
    paperSize: settings?.paperSize || '80mm',
    barcodeFormat: settings?.barcodeFormat || 'CODE128',
    seeded: settings?.seeded ?? false,
  });
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveSettings(form, actor);
      notify('تم حفظ إعدادات المتجر بنجاح.');
      await onRefresh();
    } catch {
      notify('تعذر حفظ الإعدادات.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleBackupDownload = () => {
    const blob = new Blob([JSON.stringify(backupPayload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `redline-erp-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('تم تنزيل نسخة احتياطية كاملة بصيغة JSON.');
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-950">الإعدادات العامة والنسخ الاحتياطي</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          تهيئة بيانات متجر RED LINE وتنسيق الفواتير والباركود وتصدير النسخ الاحتياطية.
        </p>
      </div>

      <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="space-y-1">
            <span className="text-xs font-semibold text-slate-700">اسم المتجر</span>
            <input value={form.storeName} onChange={(e) => setForm({ ...form, storeName: e.target.value })} className="w-full h-11 px-3 rounded-lg border border-slate-300 text-sm font-bold" />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-semibold text-slate-700">رقم الهاتف</span>
            <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} dir="ltr" className="w-full h-11 px-3 rounded-lg border border-slate-300 text-sm font-mono" />
          </label>
          <label className="space-y-1 md:col-span-2">
            <span className="text-xs font-semibold text-slate-700">عنوان المتجر</span>
            <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full h-11 px-3 rounded-lg border border-slate-300 text-sm" />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-semibold text-slate-700">سعر صرف الدولار الافتراضي (د.ع)</span>
            <input type="number" min={1} value={form.defaultExchangeRate} onChange={(e) => setForm({ ...form, defaultExchangeRate: Number(e.target.value) || 1500 })} className="w-full h-11 px-3 rounded-lg border border-slate-300 text-sm font-mono" />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-semibold text-slate-700">الحد الافتراضي لتنبيه المخزون</span>
            <input type="number" min={0} value={form.defaultMinStock} onChange={(e) => setForm({ ...form, defaultMinStock: Number(e.target.value) || 5 })} className="w-full h-11 px-3 rounded-lg border border-slate-300 text-sm font-mono" />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-semibold text-slate-700">حجم ورق طباعة الفواتير</span>
            <select value={form.paperSize} onChange={(e) => setForm({ ...form, paperSize: e.target.value as '80mm' | 'A4' })} className="w-full h-11 px-3 rounded-lg border border-slate-300 bg-white text-sm">
              <option value="80mm">طابعة حرارية 80mm</option>
              <option value="A4">ورق A4</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-xs font-semibold text-slate-700">تنسيق الباركود</span>
            <select value={form.barcodeFormat} onChange={(e) => setForm({ ...form, barcodeFormat: e.target.value as 'CODE128' | 'EAN13' })} className="w-full h-11 px-3 rounded-lg border border-slate-300 bg-white text-sm">
              <option value="CODE128">CODE128 (مرن)</option>
              <option value="EAN13">EAN13 (دولي)</option>
            </select>
          </label>
          <label className="space-y-1 md:col-span-2">
            <span className="text-xs font-semibold text-slate-700">نص ترويسة الفاتورة</span>
            <input value={form.invoiceHeaderNote} onChange={(e) => setForm({ ...form, invoiceHeaderNote: e.target.value })} className="w-full h-11 px-3 rounded-lg border border-slate-300 text-sm" />
          </label>
          <label className="space-y-1 md:col-span-2">
            <span className="text-xs font-semibold text-slate-700">نص تذييل الفاتورة</span>
            <input value={form.invoiceFooterNote} onChange={(e) => setForm({ ...form, invoiceFooterNote: e.target.value })} className="w-full h-11 px-3 rounded-lg border border-slate-300 text-sm" />
          </label>
        </div>

        <div className="text-xs text-slate-500 bg-slate-50 p-3 rounded-lg border border-slate-200">
          العملة الأساسية: <strong>IQD (دينار عراقي)</strong> · العملة الثانوية: <strong>USD (دولار أمريكي)</strong> · طريقة حساب التكلفة: <strong>متوسط التكلفة المرجح المتحرك</strong>
        </div>

        <div className="flex flex-wrap gap-3">
          <button type="submit" disabled={saving} className="px-6 h-11 bg-red-600 hover:bg-red-700 text-white rounded-lg font-bold text-sm flex items-center gap-2 disabled:opacity-60">
            <Save className="w-4 h-4" /> {saving ? 'جارٍ الحفظ...' : 'حفظ الإعدادات'}
          </button>
          <button type="button" onClick={handleBackupDownload} className="px-5 h-11 bg-slate-950 hover:bg-obsidian-800 text-white rounded-lg font-bold text-sm flex items-center gap-2">
            <Download className="w-4 h-4" /> تنزيل نسخة احتياطية (JSON)
          </button>
        </div>
      </form>
    </div>
  );
}
