export function formatIQD(value: number | undefined | null): string {
  const num = Math.round(Number(value) || 0);
  return `${num.toLocaleString('en-US')} د.ع`;
}

export function formatUSD(value: number | undefined | null): string {
  const num = Number(value) || 0;
  return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatNumber(value: number | undefined | null): string {
  const num = Number(value) || 0;
  return num.toLocaleString('en-US');
}

export function formatDateTime(ts: unknown): string {
  if (!ts) return '—';
  let date: Date | null = null;
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    date = (ts as { toDate: () => Date }).toDate();
  } else if (ts instanceof Date) {
    date = ts;
  } else if (typeof ts === 'string' || typeof ts === 'number') {
    date = new Date(ts);
  }
  if (!date || Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('ar-IQ', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function generateInvoiceNumber(prefix: string): string {
  const now = new Date();
  const y = String(now.getFullYear()).slice(-2);
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${y}${m}${d}-${rand}`;
}

export function generateId(prefix = 'id'): string {
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '');
  const rand = Math.random().toString(36).slice(2, 10);
  return `${safePrefix}_${Date.now().toString(36)}_${rand}`;
}

export const DEFAULT_PRODUCT_IMAGES = [
  '/src/assets/images/prod_ceramic_wax_1798151825728.jpg',
  '/src/assets/images/prod_snow_foam_1798151826709.jpg',
  '/src/assets/images/prod_microfiber_pack_1798151826308.jpg',
  '/src/assets/images/prod_tire_shine_1798151827364.jpg',
];

export const HERO_LOGIN_IMAGE = '/src/assets/images/redline_hero_login_1798151825891.jpg';

export const PRODUCT_CATEGORIES = [
  'العناية والتلميع',
  'الغسيل والشامبو',
  'المناشف والإكسسوارات',
  'العناية بالإطارات والجنوط',
  'تنظيف المقصورة الداخلية',
  'الحماية والسيراميك',
  'المعطرات',
  'أدوات الغسيل والمضخات',
  'إكسسوارات السيارات',
];

export const PRODUCT_UNITS = ['قطعة', 'عبوة', 'لتر', 'مل', 'مجموعة', 'كرتون'];

export const EXPENSE_CATEGORIES = [
  'إيجار المحل',
  'الكهرباء',
  'الإنترنت',
  'أجور العمال',
  'النقل والشحن',
  'الصيانة',
  'التسويق والإعلانات',
  'مصاريف أخرى',
];

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  cash: 'نقداً',
  card: 'بطاقة',
  transfer: 'تحويل',
  credit: 'آجل',
  credit_balance: 'رصيد الزبون',
};

export const ROLE_LABELS: Record<string, string> = {
  admin: 'المدير العام',
  sales: 'موظف المبيعات',
  inventory: 'مسؤول المخزون',
};

export const STOCK_MOVEMENT_LABELS: Record<string, string> = {
  purchase_in: 'دخول مشتريات',
  manual_in: 'إدخال يدوي',
  sale_out: 'خروج بيع',
  manual_out: 'إخراج يدوي',
  adjustment: 'تسوية جرد',
  damaged: 'تالف',
  return_restock: 'مرتجع صالح',
  return_damaged: 'مرتجع تالف',
  transfer: 'نقل موقع',
};

export const CASH_TX_LABELS: Record<string, string> = {
  opening: 'رصيد افتتاحي',
  cash_sale: 'مبيعات نقدية',
  debt_collection: 'تحصيل دين',
  cash_purchase: 'مشتريات نقدية',
  supplier_payment: 'دفعة مورد',
  expense: 'مصروف تشغيلي',
  refund: 'استرجاع مبلغ',
  withdrawal: 'سحب نقدي',
  deposit: 'إيداع نقدي',
};
