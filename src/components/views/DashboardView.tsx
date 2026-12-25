import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowUpRight,
  Database,
  DollarSign,
  Package,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import type {
  AppRoute,
  CashTransaction,
  Customer,
  Expense,
  Product,
  Purchase,
  Sale,
  SaleReturn,
  Supplier,
  UserRole,
} from '../../types/erp';
import {
  calculateCashDrawerSummary,
  calculatePeriodFinancialReport,
  getDateRangePreset,
  toDateKey,
} from '../../utils/erpCalculations';
import { formatIQD, formatNumber } from '../../utils/formatters';

type DatePreset = 'today' | 'yesterday' | 'last7' | 'last30' | 'this_month' | 'last_month' | 'custom';

interface DashboardViewProps {
  role: UserRole;
  products: Product[];
  sales: Sale[];
  returns: SaleReturn[];
  purchases: Purchase[];
  expenses: Expense[];
  customers: Customer[];
  suppliers: Supplier[];
  cashTransactions: CashTransaction[];
  currentExchangeRate: number;
  isSeeded: boolean;
  onSeedStarter: () => Promise<void>;
  onNavigate: (route: AppRoute) => void;
}

export function DashboardView({
  role,
  products,
  sales,
  returns,
  purchases,
  expenses,
  customers,
  suppliers,
  cashTransactions,
  currentExchangeRate,
  isSeeded,
  onSeedStarter,
  onNavigate,
}: DashboardViewProps) {
  const [preset, setPreset] = useState<DatePreset>('this_month');
  const [customStart, setCustomStart] = useState(toDateKey());
  const [customEnd, setCustomEnd] = useState(toDateKey());
  const [seeding, setSeeding] = useState(false);

  const canSeeFinancials = role === 'admin';
  const todayKey = toDateKey();

  const { startDate, endDate } = useMemo(() => {
    if (preset === 'custom') {
      return { startDate: customStart || todayKey, endDate: customEnd || todayKey };
    }
    return getDateRangePreset(preset);
  }, [preset, customStart, customEnd, todayKey]);

  const metrics = useMemo(() => {
    const todayRange = getDateRangePreset('today');
    const monthRange = getDateRangePreset('this_month');

    const todayReport = calculatePeriodFinancialReport({
      sales,
      returns,
      expenses,
      startDate: todayRange.startDate,
      endDate: todayRange.endDate,
    });
    const monthReport = calculatePeriodFinancialReport({
      sales,
      returns,
      expenses,
      startDate: monthRange.startDate,
      endDate: monthRange.endDate,
    });
    const selectedReport = calculatePeriodFinancialReport({
      sales,
      returns,
      expenses,
      startDate,
      endDate,
    });

    const activeProducts = products.filter((p) => !p.archived);
    const totalInventoryCostValue = activeProducts.reduce(
      (sum, p) => sum + Math.max(0, p.currentQty) * Math.max(0, p.unitCostIQD),
      0,
    );
    const totalStockQty = activeProducts.reduce((sum, p) => sum + Math.max(0, p.currentQty), 0);
    const lowStockCount = activeProducts.filter((p) => p.currentQty > 0 && p.currentQty <= p.minStock).length;
    const outOfStockCount = activeProducts.filter((p) => p.currentQty <= 0).length;

    const totalCustomerReceivables = customers.reduce((sum, c) => sum + Math.max(0, c.balanceIQD), 0);
    const totalSupplierPayables = suppliers.reduce((sum, s) => sum + Math.max(0, s.balanceIQD), 0);

    const cashSummary = calculateCashDrawerSummary(cashTransactions);

    return {
      todayReport,
      monthReport,
      selectedReport,
      activeProductsCount: activeProducts.length,
      totalStockQty,
      totalInventoryCostValue,
      lowStockCount,
      outOfStockCount,
      totalCustomerReceivables,
      totalSupplierPayables,
      cashBalance: cashSummary.expectedBalanceIQD,
    };
  }, [products, sales, returns, expenses, customers, suppliers, cashTransactions, startDate, endDate]);

  // Chart 1: Last 30 days daily sales & profit
  const last30DaysChart = useMemo(() => {
    const map = new Map<string, { day: string; sales: number; profit: number; retail: number; wholesale: number }>();
    const today = new Date();
    for (let i = 29; i >= 0; i--) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
      const key = toDateKey(d);
      map.set(key, {
        day: `${d.getDate()}/${d.getMonth() + 1}`,
        sales: 0,
        profit: 0,
        retail: 0,
        wholesale: 0,
      });
    }
    for (const s of sales) {
      if (s.status === 'cancelled') continue;
      const bucket = map.get(s.saleDate);
      if (bucket) {
        bucket.sales += s.totalIQD;
        bucket.profit += s.grossProfitIQD;
        if (s.saleType === 'wholesale') bucket.wholesale += s.totalIQD;
        else bucket.retail += s.totalIQD;
      }
    }
    return Array.from(map.values());
  }, [sales]);

  // Chart 2: Retail vs Wholesale
  const retailVsWholesale = useMemo(
    () => [
      { name: 'مبيعات المفرد', value: metrics.selectedReport.retailSalesIQD },
      { name: 'مبيعات الجملة', value: metrics.selectedReport.wholesaleSalesIQD },
    ],
    [metrics.selectedReport],
  );

  // Chart 3 & 4: Top selling & slow moving products
  const { topProducts, slowProducts } = useMemo(() => {
    const soldMap = new Map<string, { name: string; qty: number; revenue: number }>();
    for (const p of products.filter((x) => !x.archived)) {
      soldMap.set(p.id, { name: p.nameAr, qty: 0, revenue: 0 });
    }
    for (const s of sales) {
      if (s.status === 'cancelled' || s.saleDate < startDate || s.saleDate > endDate) continue;
      for (const item of s.items) {
        const cur = soldMap.get(item.productId) || { name: item.productName, qty: 0, revenue: 0 };
        cur.qty += item.qty;
        cur.revenue += item.lineTotalIQD;
        soldMap.set(item.productId, cur);
      }
    }
    const all = Array.from(soldMap.values());
    const top = [...all]
      .filter((x) => x.qty > 0)
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 6)
      .map((x) => ({ ...x, shortName: x.name.length > 18 ? `${x.name.slice(0, 18)}…` : x.name }));
    const slow = [...all]
      .sort((a, b) => a.qty - b.qty)
      .slice(0, 6)
      .map((x) => ({ ...x, shortName: x.name.length > 18 ? `${x.name.slice(0, 18)}…` : x.name }));
    return { topProducts: top, slowProducts: slow };
  }, [products, sales, startDate, endDate]);

  // Chart 5: Inventory value progression (reconstructed from current value, purchases, sales COGS)
  const inventoryValueTrend = useMemo(() => {
    const byDate = new Map<string, number>();
    const today = new Date();
    let runningVal = metrics.totalInventoryCostValue;
    const result: { day: string; value: number }[] = [];

    // Net change per date
    for (const s of sales) {
      if (s.status === 'cancelled') continue;
      byDate.set(s.saleDate, (byDate.get(s.saleDate) || 0) - s.totalCOGS);
    }
    for (const p of purchases) {
      let pDate = new Date();
      const ts = p.createdAt;
      if (ts && typeof ts === 'object' && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
        pDate = (ts as { toDate: () => Date }).toDate();
      } else if (ts instanceof Date) {
        pDate = ts;
      } else if (typeof ts === 'string' || typeof ts === 'number') {
        const parsed = new Date(ts);
        if (!Number.isNaN(parsed.getTime())) pDate = parsed;
      }
      const key = toDateKey(pDate);
      byDate.set(key, (byDate.get(key) || 0) + p.totalIQD);
    }

    for (let i = 0; i < 14; i++) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
      const key = toDateKey(d);
      result.unshift({ day: `${d.getDate()}/${d.getMonth() + 1}`, value: Math.max(0, Math.round(runningVal)) });
      runningVal -= byDate.get(key) || 0;
    }
    return result;
  }, [metrics.totalInventoryCostValue, sales, purchases]);

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await onSeedStarter();
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Filter Bar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-950 tracking-tight">لوحة التحكم الرئيسية</h1>
          <p className="text-sm text-slate-500 mt-1">
            ملخص الأداء المالي والمخزني · سعر الصرف المعتمد:{' '}
            <span className="font-mono font-semibold text-slate-800 tabular-nums">
              1 USD = {formatNumber(currentExchangeRate)} IQD
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            {(
              [
                { id: 'today', label: 'اليوم' },
                { id: 'yesterday', label: 'الأمس' },
                { id: 'last7', label: 'آخر 7 أيام' },
                { id: 'last30', label: 'آخر 30 يوماً' },
                { id: 'this_month', label: 'هذا الشهر' },
                { id: 'last_month', label: 'الشهر السابق' },
                { id: 'custom', label: 'فترة مخصصة' },
              ] as { id: DatePreset; label: string }[]
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setPreset(item.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  preset === item.id
                    ? 'bg-slate-950 text-white'
                    : 'text-slate-700 hover:bg-white/70'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {preset === 'custom' && (
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-mono"
                aria-label="من تاريخ"
              />
              <span className="text-xs text-slate-500">إلى</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-mono"
                aria-label="إلى تاريخ"
              />
            </div>
          )}
        </div>
      </div>

      {/* Starter Seed Banner (shown strictly when catalog empty and not seeded) */}
      {products.length === 0 && !isSeeded && role === 'admin' && (
        <div className="bg-obsidian-950 text-white rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-obsidian-800">
          <div className="space-y-1">
            <h2 className="text-base font-bold flex items-center gap-2">
              <Database className="w-5 h-5 text-red-500" />
              متجرك جاهز للانطلاق
            </h2>
            <p className="text-xs text-slate-400">
              يمكنك البدء بإضافة منتجاتك مباشرة أو تحميل حزمة بيانات تجريبية أولية (4 منتجات ومورد وزبون) لاستكشاف النظام.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleSeed}
              disabled={seeding}
              className="px-4 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm font-semibold transition-colors whitespace-nowrap disabled:opacity-60"
            >
              {seeding ? 'جارٍ التحميل...' : 'تحميل بيانات تجريبية'}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('products')}
              className="px-4 py-2.5 border border-slate-700 hover:bg-slate-800 text-white rounded-lg text-sm font-semibold transition-colors whitespace-nowrap"
            >
              إضافة منتج جديد
            </button>
          </div>
        </div>
      )}

      {/* Primary KPI Grid (12 metrics) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        <KpiCard
          title="مبيعات اليوم"
          value={formatIQD(metrics.todayReport.netSalesIQD)}
          meta={`${metrics.todayReport.invoiceCount} فاتورة اليوم`}
          accent="red"
          onClick={() => onNavigate('sales_returns')}
        />
        <KpiCard
          title="مبيعات الشهر الحالي"
          value={formatIQD(metrics.monthReport.netSalesIQD)}
          meta={`${metrics.monthReport.invoiceCount} فاتورة هذا الشهر`}
          onClick={() => onNavigate('reports')}
        />
        {canSeeFinancials ? (
          <>
            <KpiCard
              title="الربح الإجمالي (الفترة)"
              value={formatIQD(metrics.selectedReport.grossProfitIQD)}
              meta={`تكلفة البضاعة المباعة: ${formatIQD(metrics.selectedReport.cogsIQD)}`}
              accent="emerald"
              onClick={() => onNavigate('reports')}
            />
            <KpiCard
              title="صافي الأرباح بعد المصروفات"
              value={formatIQD(metrics.selectedReport.netProfitIQD)}
              meta={`مصروفات الفترة: ${formatIQD(metrics.selectedReport.expensesIQD)}`}
              accent={metrics.selectedReport.netProfitIQD >= 0 ? 'emerald' : 'red'}
              onClick={() => onNavigate('reports')}
            />
            <KpiCard
              title="قيمة المخزون بالتكلفة"
              value={formatIQD(metrics.totalInventoryCostValue)}
              meta={`${formatNumber(metrics.totalStockQty)} وحدة متوفرة`}
              onClick={() => onNavigate('inventory')}
            />
          </>
        ) : (
          <KpiCard
            title="إجمالي القطع بالمخزون"
            value={formatNumber(metrics.totalStockQty)}
            meta="حسب الجرد الحالي"
            onClick={() => onNavigate('inventory')}
          />
        )}
        <KpiCard
          title="عدد المنتجات النشطة"
          value={formatNumber(metrics.activeProductsCount)}
          meta="صنف مسجل في المتجر"
          onClick={() => onNavigate('products')}
        />
        <KpiCard
          title="تنبيهات إعادة الطلب"
          value={formatNumber(metrics.lowStockCount)}
          meta="وصلت للحد الأدنى"
          accent={metrics.lowStockCount > 0 ? 'amber' : 'neutral'}
          onClick={() => onNavigate('inventory')}
        />
        <KpiCard
          title="المنتجات النافدة"
          value={formatNumber(metrics.outOfStockCount)}
          meta="الكمية تساوي صفر"
          accent={metrics.outOfStockCount > 0 ? 'red' : 'neutral'}
          onClick={() => onNavigate('inventory')}
        />
        <KpiCard
          title="المبالغ المستحقة لدى الزبائن"
          value={formatIQD(metrics.totalCustomerReceivables)}
          meta="ذمم مبيعات آجلة"
          accent={metrics.totalCustomerReceivables > 0 ? 'amber' : 'neutral'}
          onClick={() => onNavigate('customers')}
        />
        {canSeeFinancials && (
          <>
            <KpiCard
              title="الديون المستحقة للموردين"
              value={formatIQD(metrics.totalSupplierPayables)}
              meta="ذمم مشتريات آجلة"
              accent={metrics.totalSupplierPayables > 0 ? 'red' : 'neutral'}
              onClick={() => onNavigate('suppliers')}
            />
            <KpiCard
              title="المصروفات (اليوم / الشهر)"
              value={formatIQD(metrics.monthReport.expensesIQD)}
              meta={`مصروفات اليوم: ${formatIQD(metrics.todayReport.expensesIQD)}`}
              onClick={() => onNavigate('expenses_cash')}
            />
            <KpiCard
              title="رصيد الصندوق النقدي"
              value={formatIQD(metrics.cashBalance)}
              meta="النقد الفعلي دون الآجل"
              accent="dark"
              onClick={() => onNavigate('expenses_cash')}
            />
          </>
        )}
      </div>

      {/* Quick Operations Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => onNavigate('pos')}
          className="h-14 px-4 bg-red-600 hover:bg-red-700 text-white rounded-xl font-bold text-sm flex items-center justify-between transition-colors cursor-pointer"
        >
          <span>فتح نقطة البيع POS</span>
          <ArrowUpRight className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={() => onNavigate('products')}
          className="h-14 px-4 bg-white hover:bg-slate-50 border border-slate-200 text-slate-900 rounded-xl font-bold text-sm flex items-center justify-between transition-colors cursor-pointer"
        >
          <span>إدارة وإضافة المنتجات</span>
          <Package className="w-5 h-5 text-slate-500" />
        </button>
        <button
          type="button"
          onClick={() => onNavigate('purchases')}
          className="h-14 px-4 bg-white hover:bg-slate-50 border border-slate-200 text-slate-900 rounded-xl font-bold text-sm flex items-center justify-between transition-colors cursor-pointer"
        >
          <span>فاتورة شراء جديدة</span>
          <TrendingUp className="w-5 h-5 text-slate-500" />
        </button>
        <button
          type="button"
          onClick={() => onNavigate('exchange_rates')}
          className="h-14 px-4 bg-white hover:bg-slate-50 border border-slate-200 text-slate-900 rounded-xl font-bold text-sm flex items-center justify-between transition-colors cursor-pointer"
        >
          <span>سعر صرف الدولار</span>
          <DollarSign className="w-5 h-5 text-slate-500" />
        </button>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <div className="xl:col-span-2 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-slate-950">المبيعات اليومية خلال آخر 30 يوماً</h2>
            <span className="text-xs text-slate-500">دينار عراقي</span>
          </div>
          <div className="h-[270px]" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={last30DaysChart}>
                <defs>
                  <linearGradient id="redSalesGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#dc2626" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#dc2626" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                <Tooltip formatter={(val) => [formatIQD(Number(val)), 'المبيعات']} />
                <Area type="monotone" dataKey="sales" stroke="#dc2626" strokeWidth={2.2} fill="url(#redSalesGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-base font-bold text-slate-950 mb-4">مقارنة المبيعات: جملة ومفرد</h2>
          <div className="h-[270px]" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={retailVsWholesale}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={62}
                  outerRadius={92}
                  paddingAngle={3}
                >
                  <Cell fill="#0a0a0c" />
                  <Cell fill="#dc2626" />
                </Pie>
                <Tooltip formatter={(val) => formatIQD(Number(val))} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {canSeeFinancials && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-base font-bold text-slate-950 mb-4">الأرباح الإجمالية اليومية</h2>
            <div className="h-[240px]" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={last30DaysChart.slice(-14)}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                  <Tooltip formatter={(val) => [formatIQD(Number(val)), 'الربح الإجمالي']} />
                  <Bar dataKey="profit" fill="#0a0a0c" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-base font-bold text-slate-950 mb-4">تطور قيمة المخزون (آخر 14 يوماً)</h2>
            <div className="h-[240px]" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={inventoryValueTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                  <Tooltip formatter={(val) => [formatIQD(Number(val)), 'قيمة المخزون']} />
                  <Line type="monotone" dataKey="value" stroke="#dc2626" strokeWidth={2.5} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-base font-bold text-slate-950 mb-4">أكثر المنتجات مبيعاً (في الفترة)</h2>
          {topProducts.length === 0 ? (
            <p className="text-sm text-slate-500 text-center py-12">لا توجد مبيعات مسجلة في هذه الفترة بعد.</p>
          ) : (
            <div className="h-[230px]" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topProducts} layout="vertical" margin={{ left: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis type="number" tick={{ fontSize: 11 }} />
                  <YAxis type="category" dataKey="shortName" width={120} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(val) => [`${val} وحدة`, 'المباع']} />
                  <Bar dataKey="qty" fill="#dc2626" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-slate-950">المنتجات الأقل حركة</h2>
            <AlertTriangle className="w-4 h-4 text-amber-500" />
          </div>
          {slowProducts.length === 0 ? (
            <p className="text-sm text-slate-500 text-center py-12">أضف منتجات لعرض تحليل الحركة.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {slowProducts.map((item, idx) => (
                <div key={`${item.name}-${idx}`} className="py-2.5 flex items-center justify-between text-sm">
                  <span className="text-slate-800 font-medium truncate pl-3">{item.name}</span>
                  <span className="font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap shrink-0">
                    {item.qty} مبيع · {formatIQD(item.revenue)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Low Stock Quick Summary */}
      {(metrics.lowStockCount > 0 || metrics.outOfStockCount > 0) && (
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-bold text-slate-950 flex items-center gap-2">
              <Wallet className="w-4 h-4 text-red-600" />
              تنبيهات المخزون التي تحتاج متابعة
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs font-semibold text-red-600 hover:text-red-700"
            >
              عرض كل المخزون
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 text-xs">
                  <th className="py-2 text-right font-semibold">المنتج</th>
                  <th className="py-2 text-center font-semibold">المتوفر</th>
                  <th className="py-2 text-center font-semibold">الحد الأدنى</th>
                  <th className="py-2 text-left font-semibold">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products
                  .filter((p) => !p.archived && p.currentQty <= p.minStock)
                  .slice(0, 6)
                  .map((p) => (
                    <tr key={p.id}>
                      <td className="py-2.5 font-medium text-slate-900">{p.nameAr}</td>
                      <td className="py-2.5 text-center font-mono tabular-nums font-bold">{p.currentQty}</td>
                      <td className="py-2.5 text-center font-mono tabular-nums text-slate-500">{p.minStock}</td>
                      <td className="py-2.5 text-left text-xs font-bold">
                        <span className={p.currentQty <= 0 ? 'text-red-600' : 'text-amber-600'}>
                          {p.currentQty <= 0 ? 'نافد' : 'إعادة طلب'}
                        </span>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

interface KpiCardProps {
  title: string;
  value: string;
  meta: string;
  accent?: 'red' | 'emerald' | 'amber' | 'dark' | 'neutral';
  onClick?: () => void;
}

function KpiCard({ title, value, meta, accent = 'neutral', onClick }: KpiCardProps) {
  const isDark = accent === 'dark';
  const valueColor = isDark
    ? 'text-white'
    : accent === 'red'
      ? 'text-red-600'
      : accent === 'emerald'
        ? 'text-emerald-700'
        : accent === 'amber'
          ? 'text-amber-700'
          : 'text-slate-950';

  return (
    <button
      type="button"
      onClick={onClick}
      className={`text-right rounded-xl p-5 border transition-colors cursor-pointer w-full ${
        isDark
          ? 'bg-obsidian-950 border-obsidian-800 hover:bg-obsidian-900'
          : 'bg-white border-slate-200 hover:border-slate-300'
      }`}
    >
      <div className={`text-xs font-semibold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
        {title}
      </div>
      <div className={`text-2xl font-extrabold font-mono tabular-nums mt-2 tracking-tight ${valueColor}`}>
        {value}
      </div>
      <div className={`text-xs mt-2 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{meta}</div>
    </button>
  );
}
