import React, { useMemo, useState } from 'react';
import { ArrowLeft, Box, FileText, Search, ShoppingBag, Truck, Users } from 'lucide-react';
import type { AppRoute, Customer, Product, Purchase, Sale, StockMovement, Supplier } from '../types/erp';
import { formatIQD, STOCK_MOVEMENT_LABELS } from '../utils/formatters';
import { Modal } from './common/Modal';

interface GlobalSearchModalProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (route: AppRoute) => void;
  products: Product[];
  sales: Sale[];
  purchases: Purchase[];
  customers: Customer[];
  suppliers: Supplier[];
  stockMovements: StockMovement[];
}

export function GlobalSearchModal({
  open,
  onClose,
  onNavigate,
  products,
  sales,
  purchases,
  customers,
  suppliers,
  stockMovements,
}: GlobalSearchModalProps) {
  const [query, setQuery] = useState('');

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    return {
      products: products
        .filter(
          (p) =>
            p.nameAr.toLowerCase().includes(q) ||
            (p.nameEn || '').toLowerCase().includes(q) ||
            (p.barcode || '').toLowerCase().includes(q) ||
            p.sku.toLowerCase().includes(q),
        )
        .slice(0, 6),
      sales: sales
        .filter(
          (s) =>
            s.invoiceNumber.toLowerCase().includes(q) ||
            s.customerName.toLowerCase().includes(q),
        )
        .slice(0, 5),
      purchases: purchases
        .filter(
          (p) =>
            p.invoiceNumber.toLowerCase().includes(q) ||
            p.supplierName.toLowerCase().includes(q),
        )
        .slice(0, 5),
      customers: customers
        .filter(
          (c) =>
            c.name.toLowerCase().includes(q) || (c.phone || '').includes(q),
        )
        .slice(0, 5),
      suppliers: suppliers
        .filter(
          (s) =>
            s.name.toLowerCase().includes(q) || (s.phone || '').includes(q),
        )
        .slice(0, 5),
      movements: stockMovements
        .filter(
          (m) =>
            m.productName.toLowerCase().includes(q) ||
            m.reason.toLowerCase().includes(q),
        )
        .slice(0, 5),
    };
  }, [query, products, sales, purchases, customers, suppliers, stockMovements]);

  const go = (route: AppRoute) => {
    onNavigate(route);
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="البحث الشامل في النظام" size="lg">
      <div className="space-y-5">
        <div className="relative">
          <Search className="w-5 h-5 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث بالاسم، الباركود، SKU، رقم الفاتورة، الزبون، أو المورد..."
            className="w-full h-12 pr-11 pl-4 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-red-600"
          />
        </div>

        {!results ? (
          <p className="text-sm text-slate-500 text-center py-8">
            ابدأ بكتابة اسم المنتج أو الباركود أو رقم الفاتورة للبحث الفوري في جميع الأقسام.
          </p>
        ) : (
          <div className="space-y-4">
            {results.products.length > 0 && (
              <div>
                <h3 className="text-xs font-bold text-slate-500 mb-2 flex items-center gap-1.5">
                  <Box className="w-3.5 h-3.5" /> المنتجات
                </h3>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                  {results.products.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => go('products')}
                      className="w-full px-4 py-2.5 flex items-center justify-between text-right hover:bg-slate-50 transition-colors"
                    >
                      <div>
                        <div className="text-sm font-semibold text-slate-900">{p.nameAr}</div>
                        <div className="text-xs text-slate-500 font-mono">{p.sku} · {p.barcode || 'بدون باركود'} · الكمية: {p.currentQty}</div>
                      </div>
                      <div className="flex items-center gap-2 text-xs font-mono font-bold text-slate-900 tabular-nums">
                        {formatIQD(p.retailPriceIQD)}
                        <ArrowLeft className="w-4 h-4 text-slate-400" />
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {results.sales.length > 0 && (
              <div>
                <h3 className="text-xs font-bold text-slate-500 mb-2 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5" /> فواتير المبيعات
                </h3>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                  {results.sales.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => go('sales_returns')}
                      className="w-full px-4 py-2.5 flex items-center justify-between text-right hover:bg-slate-50 transition-colors"
                    >
                      <div>
                        <div className="text-sm font-semibold font-mono text-slate-900">{s.invoiceNumber}</div>
                        <div className="text-xs text-slate-500">{s.customerName} · {s.saleDate}</div>
                      </div>
                      <span className="text-xs font-mono font-bold tabular-nums">{formatIQD(s.totalIQD)}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {results.purchases.length > 0 && (
              <div>
                <h3 className="text-xs font-bold text-slate-500 mb-2 flex items-center gap-1.5">
                  <ShoppingBag className="w-3.5 h-3.5" /> فواتير المشتريات
                </h3>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                  {results.purchases.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => go('purchases')}
                      className="w-full px-4 py-2.5 flex items-center justify-between text-right hover:bg-slate-50 transition-colors"
                    >
                      <div>
                        <div className="text-sm font-semibold font-mono text-slate-900">{p.invoiceNumber}</div>
                        <div className="text-xs text-slate-500">{p.supplierName}</div>
                      </div>
                      <span className="text-xs font-mono font-bold tabular-nums">{formatIQD(p.totalIQD)}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {results.customers.length > 0 && (
              <div>
                <h3 className="text-xs font-bold text-slate-500 mb-2 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5" /> الزبائن
                </h3>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                  {results.customers.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => go('customers')}
                      className="w-full px-4 py-2.5 flex items-center justify-between text-right hover:bg-slate-50 transition-colors"
                    >
                      <div>
                        <div className="text-sm font-semibold text-slate-900">{c.name}</div>
                        <div className="text-xs text-slate-500 font-mono">{c.phone || '—'}</div>
                      </div>
                      <span className="text-xs font-mono font-semibold text-red-600 tabular-nums">
                        الذمة: {formatIQD(c.balanceIQD)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {results.suppliers.length > 0 && (
              <div>
                <h3 className="text-xs font-bold text-slate-500 mb-2 flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5" /> الموردون
                </h3>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                  {results.suppliers.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => go('suppliers')}
                      className="w-full px-4 py-2.5 flex items-center justify-between text-right hover:bg-slate-50 transition-colors"
                    >
                      <div>
                        <div className="text-sm font-semibold text-slate-900">{s.name}</div>
                        <div className="text-xs text-slate-500 font-mono">{s.phone || '—'}</div>
                      </div>
                      <span className="text-xs font-mono font-semibold text-red-600 tabular-nums">
                        المتبقي: {formatIQD(s.balanceIQD)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {results.movements.length > 0 && (
              <div>
                <h3 className="text-xs font-bold text-slate-500 mb-2">حركات المخزون</h3>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                  {results.movements.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => go('inventory')}
                      className="w-full px-4 py-2.5 flex items-center justify-between text-right hover:bg-slate-50 transition-colors"
                    >
                      <div>
                        <div className="text-sm font-semibold text-slate-900">{m.productName}</div>
                        <div className="text-xs text-slate-500">{STOCK_MOVEMENT_LABELS[m.type]} · {m.reason}</div>
                      </div>
                      <span className="text-xs font-mono font-bold tabular-nums">
                        {m.qtyChange > 0 ? `+${m.qtyChange}` : m.qtyChange}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {results.products.length === 0 &&
              results.sales.length === 0 &&
              results.purchases.length === 0 &&
              results.customers.length === 0 &&
              results.suppliers.length === 0 &&
              results.movements.length === 0 && (
                <p className="text-sm text-slate-500 text-center py-8">
                  لا توجد نتائج مطابقة لـ "{query}".
                </p>
              )}
          </div>
        )}
      </div>
    </Modal>
  );
}
