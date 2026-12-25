import React, { useEffect, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
import { Printer } from 'lucide-react';
import type { Product } from '../../types/erp';
import { formatIQD } from '../../utils/formatters';
import { Modal } from './Modal';

interface BarcodeLabelModalProps {
  open: boolean;
  onClose: () => void;
  product: Product | null;
  format?: 'CODE128' | 'EAN13';
}

export function BarcodeLabelModal({ open, onClose, product, format = 'CODE128' }: BarcodeLabelModalProps) {
  const [copies, setCopies] = useState(4);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const codeValue = product?.barcode?.trim() || product?.sku || '';

  useEffect(() => {
    if (!open || !product || !svgRef.current || !codeValue) return;
    try {
      const useFormat = format === 'EAN13' && /^\d{12,13}$/.test(codeValue) ? 'EAN13' : 'CODE128';
      JsBarcode(svgRef.current, codeValue, {
        format: useFormat,
        lineColor: '#000000',
        width: 2,
        height: 48,
        displayValue: true,
        fontSize: 13,
        margin: 4,
      });
    } catch {
      try {
        JsBarcode(svgRef.current, codeValue, { format: 'CODE128', width: 2, height: 48, displayValue: true });
      } catch {
        // ignore invalid barcode render
      }
    }
  }, [open, product, codeValue, format]);

  if (!product) return null;

  const handlePrint = () => {
    const win = window.open('', '', 'width=720,height=600');
    if (!win || !svgRef.current) {
      window.print();
      return;
    }
    const svgHtml = svgRef.current.outerHTML;
    const labelsHtml = Array.from({ length: Math.min(40, Math.max(1, copies)) })
      .map(
        () => `
        <div style="border:1px dashed #ccc;padding:8px 10px;width:54mm;text-align:center;font-family:Cairo,sans-serif;page-break-inside:avoid;">
          <div style="font-weight:800;font-size:10px;letter-spacing:1px;">RED LINE</div>
          <div style="font-size:10px;font-weight:600;margin:2px 0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${product.nameAr}</div>
          <div style="display:flex;justify-content:center;">${svgHtml}</div>
          <div style="font-size:11px;font-weight:700;margin-top:2px;">${formatIQD(product.retailPriceIQD)}</div>
        </div>`,
      )
      .join('');

    win.document.write(`
      <!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>ملصقات باركود - ${product.nameAr}</title></head>
      <body style="margin:10px;">
        <div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-start;">${labelsHtml}</div>
        <script>window.onload = function(){ window.print(); window.close(); };</script>
      </body></html>
    `);
    win.document.close();
  };

  return (
    <Modal open={open} onClose={onClose} title="طباعة ملصقات الباركود" subtitle={product.nameAr} size="sm">
      <div className="space-y-5">
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 flex flex-col items-center text-center">
          <div className="text-xs font-extrabold tracking-widest text-red-600 mb-1">RED LINE</div>
          <div className="text-sm font-bold text-slate-950 mb-2">{product.nameAr}</div>
          {codeValue ? (
            <svg ref={svgRef} className="max-w-full" />
          ) : (
            <p className="text-xs text-red-600">لا يوجد باركود أو SKU لهذا المنتج.</p>
          )}
          <div className="text-base font-bold font-mono text-slate-950 mt-2 tabular-nums">
            {formatIQD(product.retailPriceIQD)}
          </div>
        </div>

        <div className="flex items-center justify-between gap-4">
          <label htmlFor="label-copies" className="text-sm font-semibold text-slate-700">
            عدد الملصقات للطباعة
          </label>
          <input
            id="label-copies"
            type="number"
            min={1}
            max={40}
            value={copies}
            onChange={(e) => setCopies(Math.max(1, Math.min(40, Number(e.target.value) || 1)))}
            className="w-24 h-10 px-3 rounded-lg border border-slate-300 font-mono text-center tabular-nums"
          />
        </div>

        <button
          type="button"
          onClick={handlePrint}
          disabled={!codeValue}
          className="w-full h-11 bg-slate-950 text-white rounded-lg font-semibold flex items-center justify-center gap-2 hover:bg-red-600 transition-colors disabled:opacity-50"
        >
          <Printer className="w-4 h-4" />
          طباعة الملصقات ({copies})
        </button>
      </div>
    </Modal>
  );
}
