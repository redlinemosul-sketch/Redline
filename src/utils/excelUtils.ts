import * as XLSX from 'xlsx';
import type { Product } from '../types/erp';

export function exportRowsToExcel(rows: Record<string, unknown>[], filename: string, sheetName = 'البيانات'): void {
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!dir'] = 'rtl';
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function exportProductsToExcel(products: Product[], canViewCost: boolean): void {
  const rows = products.map((p) => {
    const base: Record<string, unknown> = {
      'الاسم بالعربية': p.nameAr,
      'الاسم بالإنجليزية': p.nameEn || '',
      'SKU': p.sku,
      'الباركود': p.barcode || '',
      'التصنيف': p.category,
      'العلامة التجارية': p.brand || '',
      'الوحدة': p.unit,
      'سعر المفرد (د.ع)': p.retailPriceIQD,
      'سعر الجملة (د.ع)': p.wholesalePriceIQD,
      'الكمية الحالية': p.currentQty,
      'الحد الأدنى': p.minStock,
      'الموقع': p.storageLocation || '',
      'المورد': p.supplierName || '',
    };
    if (canViewCost) {
      base['سعر التكلفة (د.ع)'] = p.unitCostIQD;
      base['عملة الشراء'] = p.purchaseCurrency || 'IQD';
      base['سعر الصرف المستخدم'] = p.exchangeRateUsed || 1500;
    }
    return base;
  });
  exportRowsToExcel(rows, `redline-products-${new Date().toISOString().slice(0, 10)}.xlsx`, 'المنتجات');
}

export interface ImportedProductRow {
  nameAr: string;
  nameEn?: string;
  sku: string;
  barcode?: string;
  category: string;
  brand?: string;
  unit: string;
  unitCostIQD: number;
  retailPriceIQD: number;
  wholesalePriceIQD: number;
  minStock: number;
  currentQty: number;
  storageLocation?: string;
}

export async function parseProductsFromFile(file: File): Promise<ImportedProductRow[]> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

  return rawRows
    .map((r, idx) => {
      const pick = (...keys: string[]) => {
        for (const k of keys) {
          if (r[k] !== undefined && String(r[k]).trim() !== '') return String(r[k]).trim();
        }
        return '';
      };
      const nameAr = pick('الاسم بالعربية', 'nameAr', 'الاسم', 'name');
      if (!nameAr) return null;
      return {
        nameAr,
        nameEn: pick('الاسم بالإنجليزية', 'nameEn'),
        sku: pick('SKU', 'sku', 'رمز المنتج') || `IMP-${Date.now().toString(36).slice(-4)}-${idx + 1}`,
        barcode: pick('الباركود', 'barcode'),
        category: pick('التصنيف', 'category') || 'إكسسوارات السيارات',
        brand: pick('العلامة التجارية', 'brand'),
        unit: pick('الوحدة', 'unit') || 'قطعة',
        unitCostIQD: Number(pick('سعر التكلفة (د.ع)', 'unitCostIQD', 'التكلفة', 'cost')) || 0,
        retailPriceIQD: Number(pick('سعر المفرد (د.ع)', 'retailPriceIQD', 'سعر البيع', 'retailPrice')) || 0,
        wholesalePriceIQD: Number(pick('سعر الجملة (د.ع)', 'wholesalePriceIQD', 'wholesalePrice')) || 0,
        minStock: Number(pick('الحد الأدنى', 'minStock')) || 5,
        currentQty: Number(pick('الكمية الحالية', 'currentQty', 'الكمية', 'qty')) || 0,
        storageLocation: pick('الموقع', 'storageLocation'),
      } as ImportedProductRow;
    })
    .filter((x): x is ImportedProductRow => Boolean(x));
}
