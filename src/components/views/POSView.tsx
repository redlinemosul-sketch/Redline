import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Minus,
  Plus,
  ScanBarcode,
  Search,
  ShoppingCart,
  Trash2,
  UserPlus,
} from 'lucide-react';
import type {
  Customer,
  PaymentMethod,
  Product,
  Sale,
  SaleType,
  StoreSettings,
  UserRole,
} from '../../types/erp';
import { calculateSaleTotals, resolveUnitPrice } from '../../utils/erpCalculations';
import { formatIQD, PAYMENT_METHOD_LABELS } from '../../utils/formatters';
import { BarcodeScannerModal } from '../common/BarcodeScannerModal';
import { InvoicePrintModal } from '../common/InvoicePrintModal';
import { Modal } from '../common/Modal';
import { ProductImage } from '../common/ProductImage';
import { confirmSaleTransaction, saveCustomer, type ActorContext } from '../../firebase/erpService';

interface CartLine {
  product: Product;
  qty: number;
  unitPriceIQD: number;
  customPrice: boolean;
  discountIQD: number;
}

interface POSViewProps {
  role: UserRole;
  actor: ActorContext;
  products: Product[];
  customers: Customer[];
  settings: StoreSettings | null;
  onRefresh: () => Promise<void>;
  notify: (msg: string, type?: 'success' | 'error') => void;
}

export function POSView({ role, actor, products, customers, settings, onRefresh, notify }: POSViewProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('الكل');
  const [saleType, setSaleType] = useState<SaleType>('retail');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [invoiceDiscount, setInvoiceDiscount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [paidAmount, setPaidAmount] = useState<string>('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [scannerOpen, setScannerOpen] = useState(false);
  const [printedSale, setPrintedSale] = useState<Sale | null>(null);
  const [quickCustomerOpen, setQuickCustomerOpen] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustType, setNewCustType] = useState<SaleType>('retail');
  const [belowCostModalOpen, setBelowCostModalOpen] = useState(false);
  const [hasSavedDraft, setHasSavedDraft] = useState<boolean>(() => {
    try {
      return Boolean(localStorage.getItem('redline_pos_draft'));
    } catch {
      return false;
    }
  });

  const handleSaveDraft = () => {
    if (cart.length === 0) return;
    try {
      const payload = {
        saleType,
        selectedCustomerId,
        invoiceDiscount,
        paymentMethod,
        notes,
        items: cart.map((c) => ({
          productId: c.product.id,
          qty: c.qty,
          unitPriceIQD: c.unitPriceIQD,
          customPrice: c.customPrice,
          discountIQD: c.discountIQD,
        })),
      };
      localStorage.setItem('redline_pos_draft', JSON.stringify(payload));
      setHasSavedDraft(true);
      notify('تم حفظ سلة البيع كمسودة مؤقتة.');
    } catch {
      notify('تعذر حفظ المسودة.', 'error');
    }
  };

  const handleRestoreDraft = () => {
    try {
      const raw = localStorage.getItem('redline_pos_draft');
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        saleType: SaleType;
        selectedCustomerId: string;
        invoiceDiscount: number;
        paymentMethod: PaymentMethod;
        notes: string;
        items: { productId: string; qty: number; unitPriceIQD: number; customPrice: boolean; discountIQD: number }[];
      };
      const restored: CartLine[] = [];
      for (const item of parsed.items || []) {
        const prod = products.find((p) => p.id === item.productId && !p.archived);
        if (prod) {
          restored.push({
            product: prod,
            qty: Math.min(prod.currentQty, Math.max(1, item.qty)),
            unitPriceIQD: item.unitPriceIQD,
            customPrice: item.customPrice,
            discountIQD: item.discountIQD,
          });
        }
      }
      setSaleType(parsed.saleType || 'retail');
      setSelectedCustomerId(parsed.selectedCustomerId || '');
      setInvoiceDiscount(parsed.invoiceDiscount || 0);
      setPaymentMethod(parsed.paymentMethod || 'cash');
      setNotes(parsed.notes || '');
      setCart(restored);
      localStorage.removeItem('redline_pos_draft');
      setHasSavedDraft(false);
      notify('تمت استعادة مسودة البيع.');
    } catch {
      notify('تعذر استعادة المسودة.', 'error');
    }
  };

  const canSeeCostAndProfit = role === 'admin';
  const activeProducts = useMemo(() => products.filter((p) => !p.archived), [products]);

  const categories = useMemo(() => {
    const set = new Set<string>(['الكل']);
    activeProducts.forEach((p) => set.add(p.category));
    return Array.from(set);
  }, [activeProducts]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeProducts.filter((p) => {
      if (categoryFilter !== 'الكل' && p.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.nameAr.toLowerCase().includes(q) ||
        (p.nameEn || '').toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q)
      );
    });
  }, [activeProducts, search, categoryFilter]);

  const calculation = useMemo(
    () =>
      calculateSaleTotals(
        cart.map((c) => ({
          product: c.product,
          qty: c.qty,
          unitPriceIQD: c.unitPriceIQD,
          discountIQD: c.discountIQD,
        })),
        invoiceDiscount,
        saleType,
      ),
    [cart, invoiceDiscount, saleType],
  );

  const addToCart = (product: Product) => {
    if (product.currentQty <= 0) {
      notify(`المنتج "${product.nameAr}" نافد من المخزون.`, 'error');
      return;
    }
    setCart((prev) => {
      const idx = prev.findIndex((x) => x.product.id === product.id);
      if (idx >= 0) {
        const current = prev[idx];
        const nextQty = current.qty + 1;
        if (nextQty > product.currentQty) {
          notify(`المتوفر في المخزون من "${product.nameAr}" هو ${product.currentQty} فقط.`, 'error');
          return prev;
        }
        const nextPrice = current.customPrice
          ? current.unitPriceIQD
          : resolveUnitPrice(product, nextQty, saleType);
        const copy = [...prev];
        copy[idx] = { ...current, qty: nextQty, unitPriceIQD: nextPrice };
        return copy;
      }
      return [
        ...prev,
        {
          product,
          qty: 1,
          unitPriceIQD: resolveUnitPrice(product, 1, saleType),
          customPrice: false,
          discountIQD: 0,
        },
      ];
    });
  };

  const handleSaleTypeChange = (nextType: SaleType) => {
    setSaleType(nextType);
    setCart((prev) =>
      prev.map((line) => ({
        ...line,
        unitPriceIQD: line.customPrice
          ? line.unitPriceIQD
          : resolveUnitPrice(line.product, line.qty, nextType),
      })),
    );
  };

  const updateLineQty = (productId: string, nextQty: number) => {
    setCart((prev) =>
      prev.flatMap((line) => {
        if (line.product.id !== productId) return [line];
        if (nextQty <= 0) return [];
        if (nextQty > line.product.currentQty) {
          notify(`الكمية القصوى المتاحة هي ${line.product.currentQty}.`, 'error');
          return [line];
        }
        return [
          {
            ...line,
            qty: nextQty,
            unitPriceIQD: line.customPrice
              ? line.unitPriceIQD
              : resolveUnitPrice(line.product, nextQty, saleType),
          },
        ];
      }),
    );
  };

  const updateLinePrice = (productId: string, price: number) => {
    setCart((prev) =>
      prev.map((line) =>
        line.product.id === productId
          ? { ...line, unitPriceIQD: Math.max(0, Number(price) || 0), customPrice: true }
          : line,
      ),
    );
  };

  const updateLineDiscount = (productId: string, disc: number) => {
    setCart((prev) =>
      prev.map((line) =>
        line.product.id === productId
          ? { ...line, discountIQD: Math.max(0, Number(disc) || 0) }
          : line,
      ),
    );
  };

  const handleBarcodeDetected = (code: string) => {
    const found = activeProducts.find((p) => (p.barcode || '').trim() === code.trim() || p.sku.trim() === code.trim());
    if (found) {
      addToCart(found);
      notify(`تمت إضافة "${found.nameAr}" إلى السلة.`);
    } else {
      notify(`لم يتم العثور على منتج بالباركود: ${code}`, 'error');
    }
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && search.trim()) {
      const exact = activeProducts.find(
        (p) => (p.barcode || '').trim() === search.trim() || p.sku.trim().toLowerCase() === search.trim().toLowerCase(),
      );
      if (exact) {
        addToCart(exact);
        setSearch('');
      }
    }
  };

  const handleCompleteSale = async (approvedBy?: string) => {
    if (cart.length === 0) {
      notify('أضف منتجاً واحداً على الأقل لإتمام البيع.', 'error');
      return;
    }
    if (paymentMethod === 'credit' && !selectedCustomerId) {
      notify('يجب اختيار زبون مسجل لتسجيل عملية بيع آجلة.', 'error');
      return;
    }
    if (calculation.belowCostProductIds.length > 0 && !approvedBy) {
      setBelowCostModalOpen(true);
      return;
    }

    setSubmitting(true);
    try {
      const customer = customers.find((c) => c.id === selectedCustomerId);
      const paidIQD =
        paymentMethod === 'credit'
          ? Math.min(calculation.totalIQD, Math.max(0, Number(paidAmount) || 0))
          : calculation.totalIQD;

      const { sale } = await confirmSaleTransaction({
        saleType,
        customerId: customer?.id,
        customerName: customer?.name || 'زبون نقدي',
        paymentMethod,
        paidIQD,
        draftLines: cart.map((c) => ({
          product: c.product,
          qty: c.qty,
          unitPriceIQD: c.unitPriceIQD,
          discountIQD: c.discountIQD,
        })),
        invoiceDiscountIQD: invoiceDiscount,
        belowCostApprovedBy: approvedBy,
        notes,
        actor,
      });

      setCart([]);
      setInvoiceDiscount(0);
      setPaidAmount('');
      setNotes('');
      setBelowCostModalOpen(false);
      setPrintedSale(sale);
      notify(`تم حفظ الفاتورة ${sale.invoiceNumber} وخصم الكميات بنجاح.`);
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'تعذر إتمام عملية البيع.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustName.trim()) return;
    try {
      const id = await saveCustomer(
        { name: newCustName, phone: newCustPhone, customerType: newCustType },
        null,
        actor,
      );
      await onRefresh();
      setSelectedCustomerId(id);
      setQuickCustomerOpen(false);
      setNewCustName('');
      setNewCustPhone('');
      notify('تمت إضافة الزبون وتحديده للفاتورة.');
    } catch {
      notify('تعذر إضافة الزبون.', 'error');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Right Column: Product Catalog */}
      <div className="lg:col-span-7 xl:col-span-8 space-y-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-5 h-5 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={handleSearchKeyDown}
                placeholder="ابحث بالاسم أو امسح الباركود مباشرة ثم اضغط Enter..."
                className="w-full h-12 pr-11 pl-4 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-red-600"
              />
            </div>
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="h-12 px-5 bg-slate-950 hover:bg-red-600 text-white rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ScanBarcode className="w-5 h-5" />
              مسح بالكاميرا
            </button>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  categoryFilter === cat
                    ? 'bg-red-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Product Grid */}
        {filteredProducts.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
            <p className="text-sm text-slate-500">لا توجد منتجات مطابقة للبحث الحالي.</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
            {filteredProducts.map((p) => {
              const displayPrice = saleType === 'wholesale' ? p.wholesalePriceIQD : p.retailPriceIQD;
              const isOut = p.currentQty <= 0;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => addToCart(p)}
                  disabled={isOut}
                  className={`text-right bg-white border rounded-xl overflow-hidden transition-colors flex flex-col cursor-pointer ${
                    isOut
                      ? 'border-slate-200 opacity-55 cursor-not-allowed'
                      : 'border-slate-200 hover:border-red-500 active:scale-[0.99]'
                  }`}
                >
                  <div className="aspect-square w-full bg-slate-100 overflow-hidden relative">
                    <ProductImage src={p.imageUrl} alt={p.nameAr} className="w-full h-full" />
                  </div>
                  <div className="p-3 flex-1 flex flex-col justify-between gap-2 w-full">
                    <div>
                      <div className="text-sm font-bold text-slate-950 line-clamp-2 leading-snug">
                        {p.nameAr}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono mt-1">
                        {p.sku} · متوفر: {p.currentQty}
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                      <span className="text-sm font-extrabold font-mono text-red-600 tabular-nums">
                        {formatIQD(displayPrice)}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {saleType === 'wholesale' ? 'جملة' : 'مفرد'}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Left Column: Active Cart & Checkout */}
      <div className="lg:col-span-5 xl:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden sticky top-20 flex flex-col max-h-[calc(100vh-6rem)]">
        {/* Sale Type Toggle */}
        <div className="p-4 border-b border-slate-200 bg-obsidian-950 text-white space-y-3 shrink-0">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold flex items-center gap-2">
              <ShoppingCart className="w-5 h-5 text-red-500" />
              سلة البيع ({cart.reduce((s, c) => s + c.qty, 0)})
            </h2>
            <div className="flex items-center gap-2">
              {cart.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={handleSaveDraft}
                    className="text-xs text-slate-300 hover:text-white transition-colors cursor-pointer"
                  >
                    حفظ مسودة
                  </button>
                  <button
                    type="button"
                    onClick={() => setCart([])}
                    className="text-xs text-slate-400 hover:text-red-400 transition-colors cursor-pointer"
                  >
                    تفريغ
                  </button>
                </>
              )}
              {cart.length === 0 && hasSavedDraft && (
                <button
                  type="button"
                  onClick={handleRestoreDraft}
                  className="text-xs font-semibold text-red-400 hover:text-red-300 transition-colors cursor-pointer"
                >
                  استعادة المسودة
                </button>
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-1 p-1 bg-obsidian-800 rounded-lg">
            <button
              type="button"
              onClick={() => handleSaleTypeChange('retail')}
              className={`h-9 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                saleType === 'retail' ? 'bg-red-600 text-white' : 'text-slate-300 hover:text-white'
              }`}
            >
              بيع بالمفرد
            </button>
            <button
              type="button"
              onClick={() => handleSaleTypeChange('wholesale')}
              className={`h-9 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                saleType === 'wholesale' ? 'bg-red-600 text-white' : 'text-slate-300 hover:text-white'
              }`}
            >
              بيع بالجملة
            </button>
          </div>
        </div>

        {/* Cart Items */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 p-3 min-h-[180px]">
          {cart.length === 0 ? (
            <div className="py-12 text-center text-slate-400 space-y-2">
              <ShoppingCart className="w-8 h-8 mx-auto opacity-40" />
              <p className="text-xs">اختر المنتجات من القائمة أو امسح الباركود للبدء</p>
            </div>
          ) : (
            cart.map((line) => {
              const isBelowCost = line.unitPriceIQD < line.product.unitCostIQD;
              return (
                <div key={line.product.id} className="py-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 truncate">{line.product.nameAr}</div>
                      {isBelowCost && (
                        <div className="text-[11px] font-bold text-red-600 flex items-center gap-1 mt-0.5">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          أقل من سعر التكلفة!
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => updateLineQty(line.product.id, 0)}
                      aria-label={`حذف ${line.product.nameAr}`}
                      className="text-slate-400 hover:text-red-600 p-1"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2 items-center">
                    {/* Qty Control */}
                    <div className="flex items-center border border-slate-200 rounded-lg overflow-hidden h-9">
                      <button
                        type="button"
                        onClick={() => updateLineQty(line.product.id, line.qty + 1)}
                        className="w-8 h-full flex items-center justify-center bg-slate-50 hover:bg-slate-200"
                        aria-label="زيادة الكمية"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                      <span className="flex-1 text-center font-mono font-bold text-xs tabular-nums">
                        {line.qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateLineQty(line.product.id, line.qty - 1)}
                        className="w-8 h-full flex items-center justify-center bg-slate-50 hover:bg-slate-200"
                        aria-label="تقليل الكمية"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Unit Price */}
                    <div>
                      <input
                        type="number"
                        value={line.unitPriceIQD}
                        onChange={(e) => updateLinePrice(line.product.id, Number(e.target.value))}
                        aria-label="سعر الوحدة"
                        className="w-full h-9 px-2 rounded-lg border border-slate-200 font-mono text-xs text-center tabular-nums"
                      />
                    </div>

                    {/* Discount */}
                    <div>
                      <input
                        type="number"
                        min={0}
                        placeholder="خصم"
                        value={line.discountIQD || ''}
                        onChange={(e) => updateLineDiscount(line.product.id, Number(e.target.value))}
                        aria-label="خصم المنتج"
                        className="w-full h-9 px-2 rounded-lg border border-slate-200 font-mono text-xs text-center tabular-nums"
                      />
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Checkout Footer */}
        <div className="p-4 border-t border-slate-200 bg-slate-50 space-y-3 shrink-0">
          {/* Customer Selection */}
          <div className="flex gap-2">
            <select
              value={selectedCustomerId}
              onChange={(e) => {
                setSelectedCustomerId(e.target.value);
                const c = customers.find((x) => x.id === e.target.value);
                if (c) handleSaleTypeChange(c.customerType);
              }}
              aria-label="اختر الزبون"
              className="flex-1 h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
            >
              <option value="">زبون نقدي عام</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.customerType === 'wholesale' ? 'جملة' : 'مفرد'})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setQuickCustomerOpen(true)}
              aria-label="إضافة زبون جديد"
              className="w-10 h-10 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 flex items-center justify-center shrink-0"
            >
              <UserPlus className="w-4 h-4 text-slate-700" />
            </button>
          </div>

          {/* Payment Method */}
          <div className="grid grid-cols-4 gap-1.5">
            {(['cash', 'card', 'transfer', 'credit'] as PaymentMethod[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setPaymentMethod(m)}
                className={`h-9 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                  paymentMethod === m
                    ? 'bg-slate-950 text-white border-slate-950'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                }`}
              >
                {PAYMENT_METHOD_LABELS[m]}
              </button>
            ))}
          </div>

          {paymentMethod === 'credit' && (
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-700">دفعة مقدمة (د.ع):</label>
              <input
                type="number"
                min={0}
                max={calculation.totalIQD}
                value={paidAmount}
                onChange={(e) => setPaidAmount(e.target.value)}
                placeholder="0"
                className="w-36 h-9 px-3 rounded-lg border border-slate-300 bg-white font-mono text-xs text-center tabular-nums"
              />
            </div>
          )}

          {/* Invoice Discount */}
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-semibold text-slate-700">خصم على الفاتورة:</label>
            <input
              type="number"
              min={0}
              value={invoiceDiscount || ''}
              onChange={(e) => setInvoiceDiscount(Math.max(0, Number(e.target.value) || 0))}
              placeholder="0"
              className="w-36 h-9 px-3 rounded-lg border border-slate-300 bg-white font-mono text-xs text-center tabular-nums"
            />
          </div>

          {/* Totals */}
          <div className="space-y-1 pt-2 border-t border-slate-200 text-sm">
            <div className="flex justify-between text-xs text-slate-500">
              <span>المجموع الفرعي:</span>
              <span className="font-mono tabular-nums">{formatIQD(calculation.subtotalIQD)}</span>
            </div>
            {canSeeCostAndProfit && (
              <div className="flex justify-between text-xs text-emerald-700 font-semibold">
                <span>الربح المتوقع:</span>
                <span className="font-mono tabular-nums">{formatIQD(calculation.grossProfitIQD)}</span>
              </div>
            )}
            <div className="flex justify-between text-lg font-extrabold text-slate-950 pt-1">
              <span>الإجمالي:</span>
              <span className="font-mono tabular-nums text-red-600">{formatIQD(calculation.totalIQD)}</span>
            </div>
          </div>

          <button
            type="button"
            disabled={submitting || cart.length === 0}
            onClick={() => handleCompleteSale()}
            className="w-full h-13 bg-red-600 hover:bg-red-700 text-white rounded-xl font-extrabold text-base flex items-center justify-center gap-2 transition-colors disabled:opacity-50 cursor-pointer"
          >
            <CheckCircle2 className="w-5 h-5" />
            {submitting ? 'جارٍ اعتماد الفاتورة...' : 'تأكيد وإصدار الفاتورة'}
          </button>
        </div>
      </div>

      {/* Modals */}
      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={handleBarcodeDetected}
      />

      <InvoicePrintModal
        open={Boolean(printedSale)}
        onClose={() => setPrintedSale(null)}
        sale={printedSale}
        settings={settings}
      />

      <Modal
        open={quickCustomerOpen}
        onClose={() => setQuickCustomerOpen(false)}
        title="إضافة زبون جديد بسرعة"
        size="sm"
      >
        <form onSubmit={handleQuickAddCustomer} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">اسم الزبون *</label>
            <input
              required
              value={newCustName}
              onChange={(e) => setNewCustName(e.target.value)}
              className="w-full h-11 px-3 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">رقم الهاتف</label>
            <input
              value={newCustPhone}
              onChange={(e) => setNewCustPhone(e.target.value)}
              dir="ltr"
              className="w-full h-11 px-3 rounded-lg border border-slate-300 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">نوع الزبون</label>
            <select
              value={newCustType}
              onChange={(e) => setNewCustType(e.target.value as SaleType)}
              className="w-full h-11 px-3 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="retail">مفرد</option>
              <option value="wholesale">جملة</option>
            </select>
          </div>
          <button
            type="submit"
            className="w-full h-11 bg-slate-950 text-white rounded-lg font-bold text-sm hover:bg-red-600 transition-colors"
          >
            حفظ واختيار الزبون
          </button>
        </form>
      </Modal>

      <Modal
        open={belowCostModalOpen}
        onClose={() => setBelowCostModalOpen(false)}
        title="تحذير: بيع بسعر أقل من التكلفة"
        size="sm"
      >
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm leading-relaxed">
            تحتوي السلة على منتج واحد أو أكثر بسعر بيع أقل من سعر التكلفة المعتمد. لا يمكن إتمام البيع إلا بموافقة المدير.
          </div>
          {role === 'admin' ? (
            <button
              type="button"
              onClick={() => handleCompleteSale(actor.displayName)}
              className="w-full h-11 bg-red-600 text-white rounded-lg font-bold text-sm hover:bg-red-700"
            >
              الموافقة كمدير وإتمام البيع
            </button>
          ) : (
            <p className="text-xs text-slate-600 text-center">
              يرجى تعديل السعر أو مراجعة مدير المتجر لإعطاء الموافقة.
            </p>
          )}
        </div>
      </Modal>
    </div>
  );
}
