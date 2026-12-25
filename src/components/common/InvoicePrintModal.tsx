import React from 'react';
import { Printer } from 'lucide-react';
import type { Sale, StoreSettings } from '../../types/erp';
import { formatDateTime, formatIQD, PAYMENT_METHOD_LABELS } from '../../utils/formatters';
import { Modal } from './Modal';

interface InvoicePrintModalProps {
  open: boolean;
  onClose: () => void;
  sale: Sale | null;
  settings: StoreSettings | null;
}

export function InvoicePrintModal({ open, onClose, sale, settings }: InvoicePrintModalProps) {
  if (!sale) return null;

  const isThermal = (settings?.paperSize || '80mm') === '80mm';

  const handlePrint = () => {
    window.print();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`فاتورة بيع رقم ${sale.invoiceNumber}`}
      subtitle={`${isThermal ? 'تنسيق حراري 80mm' : 'تنسيق ورقي A4'} — جاهز للطباعة أو الحفظ PDF`}
      size={isThermal ? 'sm' : 'lg'}
    >
      <div className="space-y-4">
        <div
          id="printable-invoice"
          className={`bg-white border border-slate-200 rounded-xl p-5 mx-auto ${isThermal ? 'max-w-[340px]' : 'w-full'}`}
        >
          <div className="text-center border-b border-dashed border-slate-300 pb-3 mb-3">
            <div className="text-xl font-extrabold tracking-wide text-slate-950">
              {settings?.storeName || 'RED LINE'}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {settings?.invoiceHeaderNote || 'إكسسوارات السيارات ومنتجات العناية والتنظيف'}
            </p>
            {(settings?.address || settings?.phone) && (
              <p className="text-[11px] text-slate-500 mt-1">
                {[settings?.address, settings?.phone].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>

          <div className="text-xs space-y-1 mb-3 border-b border-slate-200 pb-3">
            <div className="flex justify-between">
              <span className="text-slate-500">رقم الفاتورة:</span>
              <span className="font-mono font-semibold text-slate-950">{sale.invoiceNumber}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">التاريخ:</span>
              <span className="text-slate-800">{formatDateTime(sale.createdAt)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">الزبون:</span>
              <span className="font-semibold text-slate-900">{sale.customerName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">نوع البيع / الدفع:</span>
              <span className="text-slate-800">
                {sale.saleType === 'wholesale' ? 'جملة' : 'مفرد'} · {PAYMENT_METHOD_LABELS[sale.paymentMethod]}
              </span>
            </div>
          </div>

          <table className="w-full text-xs mb-3">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-1.5 text-right font-semibold">المنتج</th>
                <th className="py-1.5 text-center font-semibold">الكمية</th>
                <th className="py-1.5 text-left font-semibold">السعر</th>
                <th className="py-1.5 text-left font-semibold">المجموع</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sale.items.map((item, idx) => (
                <tr key={`${item.productId}-${idx}`}>
                  <td className="py-2 text-slate-900 font-medium">{item.productName}</td>
                  <td className="py-2 text-center font-mono tabular-nums">{item.qty}</td>
                  <td className="py-2 text-left font-mono tabular-nums">{formatIQD(item.unitPriceIQD)}</td>
                  <td className="py-2 text-left font-mono font-semibold tabular-nums">{formatIQD(item.lineTotalIQD)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="border-t border-dashed border-slate-300 pt-3 space-y-1.5 text-xs">
            <div className="flex justify-between text-slate-600">
              <span>المجموع الفرعي:</span>
              <span className="font-mono tabular-nums">{formatIQD(sale.subtotalIQD)}</span>
            </div>
            {((sale.itemDiscountTotalIQD || 0) + (sale.invoiceDiscountIQD || 0)) > 0 && (
              <div className="flex justify-between text-red-600">
                <span>الخصومات:</span>
                <span className="font-mono tabular-nums">
                  -{formatIQD((sale.itemDiscountTotalIQD || 0) + (sale.invoiceDiscountIQD || 0))}
                </span>
              </div>
            )}
            <div className="flex justify-between text-sm font-extrabold text-slate-950 pt-1 border-t border-slate-200">
              <span>الصافي المطلوب:</span>
              <span className="font-mono tabular-nums">{formatIQD(sale.totalIQD)}</span>
            </div>
            <div className="flex justify-between text-slate-700">
              <span>المدفوع:</span>
              <span className="font-mono tabular-nums">{formatIQD(sale.paidIQD)}</span>
            </div>
            {sale.remainingIQD > 0 && (
              <div className="flex justify-between text-red-700 font-bold">
                <span>المتبقي (ذمة آجل):</span>
                <span className="font-mono tabular-nums">{formatIQD(sale.remainingIQD)}</span>
              </div>
            )}
          </div>

          <p className="text-[11px] text-center text-slate-500 mt-4 pt-3 border-t border-slate-100">
            {settings?.invoiceFooterNote || 'شكراً لتسوقكم من RED LINE — نعتز بثقتكم'}
          </p>
        </div>

        <div className="flex gap-3 no-print">
          <button
            type="button"
            onClick={handlePrint}
            className="flex-1 h-11 bg-slate-950 text-white rounded-lg font-semibold flex items-center justify-center gap-2 hover:bg-red-600 transition-colors"
          >
            <Printer className="w-4 h-4" />
            طباعة الفاتورة / حفظ PDF
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-5 h-11 border border-slate-300 text-slate-700 rounded-lg font-semibold hover:bg-slate-50 transition-colors"
          >
            إغلاق
          </button>
        </div>
      </div>
    </Modal>
  );
}
