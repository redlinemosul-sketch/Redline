import React, { useMemo, useRef, useState } from 'react';
import {
  Archive,
  Camera,
  Download,
  Edit3,
  History,
  Plus,
  Printer,
  RotateCcw,
  ScanBarcode,
  Search,
  Sparkles,
  Upload,
} from 'lucide-react';
import type {
  AIRecognizedProduct,
  Currency,
  Product,
  ProductPriceHistory,
  Supplier,
  TieredPrice,
  UserRole,
} from '../../types/erp';
import { convertToIQD, hasDuplicateBarcode } from '../../utils/erpCalculations';
import { exportProductsToExcel, parseProductsFromFile } from '../../utils/excelUtils';
import {
  formatDateTime,
  formatIQD,
  PRODUCT_CATEGORIES,
  PRODUCT_UNITS,
} from '../../utils/formatters';
import {
  archiveProduct,
  bulkUpdatePrices,
  saveProduct,
  type ActorContext,
} from '../../firebase/erpService';
import { BarcodeLabelModal } from '../common/BarcodeLabelModal';
import { BarcodeScannerModal } from '../common/BarcodeScannerModal';
import { Modal } from '../common/Modal';
import { ProductImage } from '../common/ProductImage';

interface ProductsViewProps {
  role: UserRole;
  actor: ActorContext;
  products: Product[];
  priceHistory: ProductPriceHistory[];
  suppliers: Supplier[];
  currentExchangeRate: number;
  barcodeFormat: 'CODE128' | 'EAN13';
  onRefresh: () => Promise<void>;
  notify: (msg: string, type?: 'success' | 'error') => void;
}

const emptyForm = (rate: number) => ({
  nameAr: '',
  nameEn: '',
  sku: '',
  barcode: '',
  category: PRODUCT_CATEGORIES[0],
  subCategory: '',
  brand: '',
  manufacturer: '',
  description: '',
  unit: 'قطعة',
  pcsPerCarton: 1,
  purchasePrice: 0,
  purchaseCurrency: 'USD' as Currency,
  exchangeRateUsed: rate,
  unitCostIQD: 0,
  retailPriceIQD: 0,
  wholesalePriceIQD: 0,
  tieredPrices: [] as TieredPrice[],
  minStock: 5,
  currentQty: 0,
  supplierId: '',
  supplierName: '',
  storageLocation: 'المستودع الرئيسي',
  notes: '',
  imageUrl: '',
  archived: false,
});

export function ProductsView({
  role,
  actor,
  products,
  priceHistory,
  suppliers,
  currentExchangeRate,
  barcodeFormat,
  onRefresh,
  notify,
}: ProductsViewProps) {
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('الكل');
  const [showArchived, setShowArchived] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [form, setForm] = useState(() => emptyForm(currentExchangeRate));
  const [saving, setSaving] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiNote, setAiNote] = useState('');

  const [scannerOpen, setScannerOpen] = useState(false);
  const [labelProduct, setLabelProduct] = useState<Product | null>(null);
  const [historyProduct, setHistoryProduct] = useState<Product | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkField, setBulkField] = useState<'retailPriceIQD' | 'wholesalePriceIQD'>('retailPriceIQD');
  const [bulkPercent, setBulkPercent] = useState(5);
  const [bulkReason, setBulkReason] = useState('');

  const aiFileRef = useRef<HTMLInputElement | null>(null);
  const importFileRef = useRef<HTMLInputElement | null>(null);

  const canViewCost = role === 'admin';
  const canEdit = role === 'admin' || role === 'inventory';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (Boolean(p.archived) !== showArchived) return false;
      if (catFilter !== 'الكل' && p.category !== catFilter) return false;
      if (!q) return true;
      return (
        p.nameAr.toLowerCase().includes(q) ||
        (p.nameEn || '').toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q) ||
        (p.brand || '').toLowerCase().includes(q)
      );
    });
  }, [products, search, catFilter, showArchived]);

  const openCreate = (prefillBarcode = '') => {
    setEditingProduct(null);
    setAiNote('');
    setForm({
      ...emptyForm(currentExchangeRate),
      barcode: prefillBarcode,
      sku: `RL-${Date.now().toString(36).slice(-5).toUpperCase()}`,
    });
    setFormOpen(true);
  };

  const openEdit = (p: Product) => {
    setEditingProduct(p);
    setAiNote('');
    setForm({
      nameAr: p.nameAr,
      nameEn: p.nameEn || '',
      sku: p.sku,
      barcode: p.barcode || '',
      category: p.category,
      subCategory: p.subCategory || '',
      brand: p.brand || '',
      manufacturer: p.manufacturer || '',
      description: p.description || '',
      unit: p.unit,
      pcsPerCarton: p.pcsPerCarton || 1,
      purchasePrice: p.purchasePrice || 0,
      purchaseCurrency: p.purchaseCurrency || 'IQD',
      exchangeRateUsed: p.exchangeRateUsed || currentExchangeRate,
      unitCostIQD: p.unitCostIQD,
      retailPriceIQD: p.retailPriceIQD,
      wholesalePriceIQD: p.wholesalePriceIQD,
      tieredPrices: p.tieredPrices || [],
      minStock: p.minStock,
      currentQty: p.currentQty,
      supplierId: p.supplierId || '',
      supplierName: p.supplierName || '',
      storageLocation: p.storageLocation || '',
      notes: p.notes || '',
      imageUrl: p.imageUrl || '',
      archived: p.archived,
    });
    setFormOpen(true);
  };

  const handleBarcodeScan = (code: string) => {
    const existing = products.find((p) => (p.barcode || '').trim() === code.trim());
    if (existing) {
      openEdit(existing);
      notify(`تم العثور على المنتج "${existing.nameAr}".`);
    } else {
      openCreate(code);
      notify(`باركود جديد: ${code} — يرجى استكمال بيانات المنتج وحفظه.`);
    }
  };

  const handleAIImageUpload = async (file: File) => {
    setAiLoading(true);
    setAiNote('');
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });

      const resp = await fetch('/api/ai/recognize-product', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: dataUrl, mimeType: file.type || 'image/jpeg' }),
      });
      const json = await resp.json();
      if (!resp.ok || !json.success) {
        throw new Error(json.error || 'تعذر تحليل الصورة.');
      }

      const detected = json.product as AIRecognizedProduct;
      setEditingProduct(null);
      setForm((prev) => ({
        ...emptyForm(currentExchangeRate),
        ...prev,
        nameAr: detected.nameAr || '',
        nameEn: detected.nameEn || '',
        brand: detected.brand || '',
        category: detected.category || PRODUCT_CATEGORIES[0],
        description: [detected.description, detected.packageSize ? `الحجم: ${detected.packageSize}` : '', detected.modelNumber ? `موديل: ${detected.modelNumber}` : '']
          .filter(Boolean)
          .join(' — '),
        barcode: detected.barcode || '',
        sku: `RL-${Date.now().toString(36).slice(-5).toUpperCase()}`,
        // Strictly leave cost/prices/quantity empty/0 for user review
        unitCostIQD: 0,
        retailPriceIQD: 0,
        wholesalePriceIQD: 0,
        currentQty: 0,
      }));
      setAiNote(
        detected.confidenceNote ||
          'تم استخراج البيانات المرئية فقط من الصورة. يرجى مراجعة الحقول وإدخال أسعار الشراء والبيع والكمية يدوياً قبل الحفظ.',
      );
      setFormOpen(true);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'تعذر التعرف على الصورة.', 'error');
    } finally {
      setAiLoading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.nameAr.trim() || !form.sku.trim()) {
      notify('يرجى إدخال اسم المنتج ورمز SKU.', 'error');
      return;
    }
    if (form.barcode.trim()) {
      const dupId = hasDuplicateBarcode(products, form.barcode, editingProduct?.id);
      if (dupId) {
        notify('هذا الباركود مستخدم بالفعل لمنتج آخر! يرجى تغييره.', 'error');
        return;
      }
    }

    setSaving(true);
    try {
      const sup = suppliers.find((s) => s.id === form.supplierId);
      const computedCost =
        form.purchasePrice > 0
          ? convertToIQD(form.purchasePrice, form.purchaseCurrency, form.exchangeRateUsed)
          : form.unitCostIQD;

      await saveProduct(
        {
          ...form,
          supplierName: sup?.name || form.supplierName,
          unitCostIQD: editingProduct ? form.unitCostIQD : computedCost,
        },
        editingProduct,
        actor,
      );
      setFormOpen(false);
      notify(editingProduct ? 'تم تحديث بيانات المنتج بنجاح.' : 'تمت إضافة المنتج الجديد بنجاح.');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'حدث خطأ أثناء الحفظ.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleExcelImport = async (file: File) => {
    try {
      const rows = await parseProductsFromFile(file);
      if (rows.length === 0) {
        notify('لم يتم العثور على صفوف صالحة في الملف.', 'error');
        return;
      }
      let added = 0;
      for (const r of rows.slice(0, 50)) {
        await saveProduct(
          {
            ...emptyForm(currentExchangeRate),
            ...r,
            archived: false,
          },
          null,
          actor,
        );
        added++;
      }
      await onRefresh();
      notify(`تم استيراد ${added} منتج بنجاح.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'تعذر قراءة ملف Excel/CSV.', 'error');
    }
  };

  const handleBulkUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await bulkUpdatePrices(filtered, bulkField, bulkPercent, bulkReason, actor);
      setBulkOpen(false);
      notify('تم تحديث الأسعار جماعياً وتسجيل التغيير في السجل.');
      await onRefresh();
    } catch {
      notify('تعذر التعديل الجماعي للأسعار.', 'error');
    }
  };

  const productHistory = useMemo(
    () => (historyProduct ? priceHistory.filter((h) => h.productId === historyProduct.id) : []),
    [historyProduct, priceHistory],
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-950">إدارة المنتجات</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {products.filter((p) => !p.archived).length} منتج نشط · {products.filter((p) => p.archived).length} مؤرشف
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={aiFileRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleAIImageUpload(f);
              e.target.value = '';
            }}
          />
          <input
            ref={importFileRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleExcelImport(f);
              e.target.value = '';
            }}
          />

          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => aiFileRef.current?.click()}
                disabled={aiLoading}
                className="h-10 px-4 bg-obsidian-950 hover:bg-obsidian-800 text-white rounded-lg text-xs font-bold flex items-center gap-2 transition-colors whitespace-nowrap disabled:opacity-60 cursor-pointer"
              >
                {aiLoading ? <Sparkles className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4 text-red-500" />}
                {aiLoading ? 'جارٍ تحليل الصورة...' : 'إضافة بالتصوير (AI)'}
              </button>
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="h-10 px-4 bg-white hover:bg-slate-50 border border-slate-300 text-slate-900 rounded-lg text-xs font-bold flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <ScanBarcode className="w-4 h-4" />
                إضافة بالباركود
              </button>
              <button
                type="button"
                onClick={() => openCreate()}
                className="h-10 px-4 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-bold flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                منتج جديد
              </button>
            </>
          )}
        </div>
      </div>

      {/* Filters & Tools */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث بالاسم العربي/الإنجليزي، الباركود، SKU، العلامة..."
              className="w-full h-10 pr-9 pl-3 rounded-lg border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-red-600"
            />
          </div>
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            aria-label="تصفية بالتصنيف"
            className="h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
          >
            <option value="الكل">جميع التصنيفات</option>
            {PRODUCT_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            className={`h-10 px-3 rounded-lg border text-xs font-semibold whitespace-nowrap ${
              showArchived ? 'bg-slate-950 text-white border-slate-950' : 'bg-white text-slate-700 border-slate-300'
            }`}
          >
            {showArchived ? 'عرض النشطة' : 'عرض الأرشيف'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {role === 'admin' && (
            <button
              type="button"
              onClick={() => setBulkOpen(true)}
              className="h-10 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap"
            >
              تعديل أسعار جماعي
            </button>
          )}
          {canEdit && (
            <button
              type="button"
              onClick={() => importFileRef.current?.click()}
              className="h-10 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5 whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" /> استيراد Excel
            </button>
          )}
          <button
            type="button"
            onClick={() => exportProductsToExcel(filtered, canViewCost)}
            className="h-10 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" /> تصدير Excel
          </button>
        </div>
      </div>

      {/* Product Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-xs">
                <th className="py-3 px-4 text-right font-bold">المنتج</th>
                <th className="py-3 px-3 text-right font-bold">SKU / الباركود</th>
                <th className="py-3 px-3 text-right font-bold">التصنيف</th>
                {canViewCost && <th className="py-3 px-3 text-left font-bold">التكلفة</th>}
                <th className="py-3 px-3 text-left font-bold">المفرد</th>
                <th className="py-3 px-3 text-left font-bold">الجملة</th>
                <th className="py-3 px-3 text-center font-bold">الكمية</th>
                <th className="py-3 px-4 text-left font-bold">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={canViewCost ? 8 : 7} className="py-12 text-center text-slate-500 text-sm">
                    لا توجد منتجات مطابقة.
                  </td>
                </tr>
              ) : (
                filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <ProductImage src={p.imageUrl} alt={p.nameAr} className="w-11 h-11 rounded-lg" />
                        <div className="min-w-0">
                          <div className="font-bold text-slate-950 truncate max-w-[240px]">{p.nameAr}</div>
                          <div className="text-xs text-slate-500 truncate max-w-[240px]">
                            {[p.brand, p.storageLocation].filter(Boolean).join(' · ') || '—'}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono text-xs text-slate-600">
                      <div>{p.sku}</div>
                      <div className="text-slate-400">{p.barcode || '—'}</div>
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-700">{p.category}</td>
                    {canViewCost && (
                      <td className="py-3 px-3 text-left font-mono text-xs text-slate-700 tabular-nums">
                        {formatIQD(p.unitCostIQD)}
                      </td>
                    )}
                    <td className="py-3 px-3 text-left font-mono text-xs font-bold text-slate-950 tabular-nums">
                      {formatIQD(p.retailPriceIQD)}
                    </td>
                    <td className="py-3 px-3 text-left font-mono text-xs text-red-600 font-semibold tabular-nums">
                      {formatIQD(p.wholesalePriceIQD)}
                    </td>
                    <td className="py-3 px-3 text-center">
                      <span
                        className={`font-mono font-bold text-xs tabular-nums ${
                          p.currentQty <= 0
                            ? 'text-red-600'
                            : p.currentQty <= p.minStock
                              ? 'text-amber-600'
                              : 'text-slate-900'
                        }`}
                      >
                        {p.currentQty}
                      </span>
                      <span className="text-[11px] text-slate-400 mr-1">{p.unit}</span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setLabelProduct(p)}
                          title="طباعة باركود"
                          aria-label={`طباعة باركود ${p.nameAr}`}
                          className="p-2 rounded-lg text-slate-500 hover:bg-slate-200 hover:text-slate-950"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                        {role === 'admin' && (
                          <button
                            type="button"
                            onClick={() => setHistoryProduct(p)}
                            title="سجل الأسعار"
                            aria-label={`سجل أسعار ${p.nameAr}`}
                            className="p-2 rounded-lg text-slate-500 hover:bg-slate-200 hover:text-slate-950"
                          >
                            <History className="w-4 h-4" />
                          </button>
                        )}
                        {canEdit && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEdit(p)}
                              title="تعديل"
                              aria-label={`تعديل ${p.nameAr}`}
                              className="p-2 rounded-lg text-slate-500 hover:bg-slate-200 hover:text-slate-950"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await archiveProduct(p, !p.archived, actor);
                                notify(p.archived ? 'تمت استعادة المنتج.' : 'تمت أرشفة المنتج دون حذف تاريخه.');
                                await onRefresh();
                              }}
                              title={p.archived ? 'استعادة' : 'أرشفة'}
                              aria-label={p.archived ? `استعادة ${p.nameAr}` : `أرشفة ${p.nameAr}`}
                              className="p-2 rounded-lg text-slate-500 hover:bg-amber-100 hover:text-amber-700"
                            >
                              {p.archived ? <RotateCcw className="w-4 h-4" /> : <Archive className="w-4 h-4" />}
                            </button>
                          </>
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

      {/* Add / Edit Product Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingProduct ? `تعديل المنتج: ${editingProduct.nameAr}` : 'إضافة منتج جديد'}
        subtitle={
          editingProduct
            ? 'لتعديل الكمية الحالية استخدم حركات المخزون أو فواتير الشراء لضمان سلامة الجرد.'
            : 'أدخل بيانات المنتج بدقة وتأكد من الأسعار قبل الحفظ.'
        }
        size="xl"
      >
        <form onSubmit={handleSave} className="space-y-5">
          {aiNote && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs leading-relaxed">
              <strong className="block mb-0.5">نتيجة تحليل الصورة بالذكاء الاصطناعي (للمراجعة):</strong>
              {aiNote}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <Field label="اسم المنتج بالعربية *">
              <input
                required
                value={form.nameAr}
                onChange={(e) => setForm({ ...form, nameAr: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label="اسم المنتج بالإنجليزية">
              <input
                value={form.nameEn}
                onChange={(e) => setForm({ ...form, nameEn: e.target.value })}
                dir="ltr"
                className={inputCls}
              />
            </Field>
            <Field label="رمز المنتج الداخلي SKU *">
              <input
                required
                value={form.sku}
                onChange={(e) => setForm({ ...form, sku: e.target.value })}
                dir="ltr"
                className={`${inputCls} font-mono`}
              />
            </Field>
            <Field label="الباركود Barcode">
              <input
                value={form.barcode}
                onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                dir="ltr"
                className={`${inputCls} font-mono`}
              />
            </Field>
            <Field label="التصنيف الرئيسي *">
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className={`${inputCls} bg-white`}
              >
                {PRODUCT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </Field>
            <Field label="التصنيف الفرعي">
              <input
                value={form.subCategory}
                onChange={(e) => setForm({ ...form, subCategory: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label="العلامة التجارية">
              <input
                value={form.brand}
                onChange={(e) => setForm({ ...form, brand: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label="الشركة المصنعة">
              <input
                value={form.manufacturer}
                onChange={(e) => setForm({ ...form, manufacturer: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label="وحدة القياس">
              <select
                value={form.unit}
                onChange={(e) => setForm({ ...form, unit: e.target.value })}
                className={`${inputCls} bg-white`}
              >
                {PRODUCT_UNITS.map((u) => (
                  <option key={u} value={u}>{u}</option>
                ))}
              </select>
            </Field>
            <Field label="عدد القطع داخل الكرتون">
              <input
                type="number"
                min={1}
                value={form.pcsPerCarton}
                onChange={(e) => setForm({ ...form, pcsPerCarton: Number(e.target.value) || 1 })}
                className={`${inputCls} font-mono`}
              />
            </Field>
            <Field label="المورد الافتراضي">
              <select
                value={form.supplierId}
                onChange={(e) => setForm({ ...form, supplierId: e.target.value })}
                className={`${inputCls} bg-white`}
              >
                <option value="">بدون تحديد</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </Field>
            <Field label="موقع التخزين">
              <input
                value={form.storageLocation}
                onChange={(e) => setForm({ ...form, storageLocation: e.target.value })}
                className={inputCls}
              />
            </Field>
          </div>

          {/* Pricing & Cost Section */}
          <div className="border-t border-slate-200 pt-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {canViewCost && (
              <>
                <Field label="عملة الشراء">
                  <select
                    value={form.purchaseCurrency}
                    onChange={(e) => {
                      const cur = e.target.value as Currency;
                      const nextCost = convertToIQD(form.purchasePrice, cur, form.exchangeRateUsed);
                      setForm({ ...form, purchaseCurrency: cur, unitCostIQD: nextCost });
                    }}
                    className={`${inputCls} bg-white`}
                  >
                    <option value="USD">دولار أمريكي (USD)</option>
                    <option value="IQD">دينار عراقي (IQD)</option>
                  </select>
                </Field>
                <Field label="سعر الشراء">
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={form.purchasePrice}
                    onChange={(e) => {
                      const val = Number(e.target.value) || 0;
                      const nextCost = convertToIQD(val, form.purchaseCurrency, form.exchangeRateUsed);
                      setForm({ ...form, purchasePrice: val, unitCostIQD: nextCost });
                    }}
                    className={`${inputCls} font-mono`}
                  />
                </Field>
                <Field label="سعر الصرف المستخدم">
                  <input
                    type="number"
                    min={1}
                    value={form.exchangeRateUsed}
                    onChange={(e) => {
                      const r = Number(e.target.value) || currentExchangeRate;
                      const nextCost = convertToIQD(form.purchasePrice, form.purchaseCurrency, r);
                      setForm({ ...form, exchangeRateUsed: r, unitCostIQD: nextCost });
                    }}
                    className={`${inputCls} font-mono`}
                  />
                </Field>
                <Field label="التكلفة النهائية (د.ع)">
                  <input
                    type="number"
                    min={0}
                    value={form.unitCostIQD}
                    onChange={(e) => setForm({ ...form, unitCostIQD: Number(e.target.value) || 0 })}
                    className={`${inputCls} font-mono font-bold`}
                  />
                </Field>
              </>
            )}
            <Field label="سعر البيع بالمفرد (د.ع) *">
              <input
                required
                type="number"
                min={0}
                value={form.retailPriceIQD}
                onChange={(e) => setForm({ ...form, retailPriceIQD: Number(e.target.value) || 0 })}
                className={`${inputCls} font-mono font-bold`}
              />
            </Field>
            <Field label="سعر البيع بالجملة (د.ع) *">
              <input
                required
                type="number"
                min={0}
                value={form.wholesalePriceIQD}
                onChange={(e) => setForm({ ...form, wholesalePriceIQD: Number(e.target.value) || 0 })}
                className={`${inputCls} font-mono font-bold`}
              />
            </Field>
            <Field label="الحد الأدنى للمخزون">
              <input
                type="number"
                min={0}
                value={form.minStock}
                onChange={(e) => setForm({ ...form, minStock: Number(e.target.value) || 0 })}
                className={`${inputCls} font-mono`}
              />
            </Field>
            {!editingProduct && (
              <Field label="الكمية الافتتاحية">
                <input
                  type="number"
                  min={0}
                  value={form.currentQty}
                  onChange={(e) => setForm({ ...form, currentQty: Number(e.target.value) || 0 })}
                  className={`${inputCls} font-mono`}
                />
              </Field>
            )}
          </div>

          {/* Tiered Pricing */}
          <div className="border-t border-slate-200 pt-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700">الأسعار المتدرجة حسب الكمية (اختياري)</span>
              <button
                type="button"
                onClick={() =>
                  setForm({
                    ...form,
                    tieredPrices: [...form.tieredPrices, { minQty: 5, priceIQD: form.wholesalePriceIQD, label: 'جملة' }],
                  })
                }
                className="text-xs font-bold text-red-600 hover:underline"
              >
                + إضافة شريحة سعرية
              </button>
            </div>
            {form.tieredPrices.map((tier, idx) => (
              <div key={idx} className="grid grid-cols-4 gap-2 items-center">
                <input
                  type="number"
                  min={2}
                  placeholder="الكمية"
                  value={tier.minQty}
                  onChange={(e) => {
                    const copy = [...form.tieredPrices];
                    copy[idx] = { ...copy[idx], minQty: Number(e.target.value) || 2 };
                    setForm({ ...form, tieredPrices: copy });
                  }}
                  className={`${inputCls} font-mono`}
                />
                <input
                  type="number"
                  min={0}
                  placeholder="السعر (د.ع)"
                  value={tier.priceIQD}
                  onChange={(e) => {
                    const copy = [...form.tieredPrices];
                    copy[idx] = { ...copy[idx], priceIQD: Number(e.target.value) || 0 };
                    setForm({ ...form, tieredPrices: copy });
                  }}
                  className={`${inputCls} font-mono`}
                />
                <input
                  placeholder="الوصف (مثال: جملة أول)"
                  value={tier.label || ''}
                  onChange={(e) => {
                    const copy = [...form.tieredPrices];
                    copy[idx] = { ...copy[idx], label: e.target.value };
                    setForm({ ...form, tieredPrices: copy });
                  }}
                  className={inputCls}
                />
                <button
                  type="button"
                  onClick={() =>
                    setForm({
                      ...form,
                      tieredPrices: form.tieredPrices.filter((_, i) => i !== idx),
                    })
                  }
                  className="text-xs text-red-600 font-semibold"
                >
                  حذف
                </button>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-slate-200 pt-4">
            <Field label="رابط صورة المنتج (اختياري)">
              <input
                value={form.imageUrl}
                onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                dir="ltr"
                placeholder="https://... أو /src/assets/..."
                className={inputCls}
              />
            </Field>
            <Field label="الوصف / ملاحظات">
              <input
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className={inputCls}
              />
            </Field>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-5 h-11 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-6 h-11 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-bold disabled:opacity-60"
            >
              {saving ? 'جارٍ الحفظ...' : editingProduct ? 'حفظ التعديلات' : 'حفظ المنتج'}
            </button>
          </div>
        </form>
      </Modal>

      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={handleBarcodeScan}
      />

      <BarcodeLabelModal
        open={Boolean(labelProduct)}
        onClose={() => setLabelProduct(null)}
        product={labelProduct}
        format={barcodeFormat}
      />

      <Modal
        open={Boolean(historyProduct)}
        onClose={() => setHistoryProduct(null)}
        title={`سجل تغير الأسعار: ${historyProduct?.nameAr || ''}`}
        size="lg"
      >
        {productHistory.length === 0 ? (
          <p className="text-sm text-slate-500 text-center py-8">لا توجد تعديلات أسعار مسجلة لهذا المنتج.</p>
        ) : (
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 text-right">التاريخ</th>
                <th className="py-2 text-left">التكلفة</th>
                <th className="py-2 text-left">المفرد</th>
                <th className="py-2 text-left">الجملة</th>
                <th className="py-2 text-right">بواسطة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {productHistory.map((h) => (
                <tr key={h.id}>
                  <td className="py-2">{formatDateTime(h.createdAt)}</td>
                  <td className="py-2 text-left font-mono">{formatIQD(h.oldCostIQD)} ← {formatIQD(h.newCostIQD)}</td>
                  <td className="py-2 text-left font-mono">{formatIQD(h.oldRetailIQD)} ← {formatIQD(h.newRetailIQD)}</td>
                  <td className="py-2 text-left font-mono">{formatIQD(h.oldWholesaleIQD)} ← {formatIQD(h.newWholesaleIQD)}</td>
                  <td className="py-2 text-right">{h.changedByName}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Modal>

      <Modal open={bulkOpen} onClose={() => setBulkOpen(false)} title="تعديل الأسعار جماعياً" size="sm">
        <form onSubmit={handleBulkUpdate} className="space-y-4">
          <p className="text-xs text-slate-500">
            سيتم تطبيق النسبة على المنتجات المعروضة حالياً ({filtered.length} منتج).
          </p>
          <Field label="نوع السعر">
            <select
              value={bulkField}
              onChange={(e) => setBulkField(e.target.value as 'retailPriceIQD' | 'wholesalePriceIQD')}
              className={`${inputCls} bg-white`}
            >
              <option value="retailPriceIQD">سعر المفرد</option>
              <option value="wholesalePriceIQD">سعر الجملة</option>
            </select>
          </Field>
          <Field label="نسبة التغيير (%) — استخدم سالب للتخفيض">
            <input
              type="number"
              step="0.5"
              value={bulkPercent}
              onChange={(e) => setBulkPercent(Number(e.target.value) || 0)}
              className={`${inputCls} font-mono`}
            />
          </Field>
          <Field label="السبب">
            <input
              value={bulkReason}
              onChange={(e) => setBulkReason(e.target.value)}
              placeholder="مثال: تحديث سعر صرف الدولار"
              className={inputCls}
            />
          </Field>
          <button
            type="submit"
            className="w-full h-11 bg-slate-950 text-white rounded-lg font-bold text-sm hover:bg-red-600"
          >
            تطبيق التعديل الجماعي
          </button>
        </form>
      </Modal>
    </div>
  );
}

const inputCls =
  'w-full h-10 px-3 rounded-lg border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-red-600';

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="block text-xs font-semibold text-slate-700">{label}</span>
      {children}
    </label>
  );
}
