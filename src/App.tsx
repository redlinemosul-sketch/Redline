import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  BarChart3,
  Boxes,
  ChevronLeft,
  ChevronRight,
  DollarSign,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  RefreshCw,
  Search,
  Settings,
  Shield,
  ShoppingBag,
  ShoppingCart,
  Truck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { auth, BOOTSTRAP_ADMIN_EMAIL, db, googleProvider, testConnection } from './firebase/config';
import {
  loadAuditLogs,
  loadCashTransactions,
  loadCustomerPayments,
  loadCustomers,
  loadDailyClosings,
  loadExchangeRates,
  loadExpenses,
  loadPriceHistory,
  loadProducts,
  loadPurchases,
  loadReturns,
  loadSales,
  loadSettings,
  loadStockMovements,
  loadSupplierPayments,
  loadSuppliers,
  loadUsers,
  seedStarterCatalog,
  type ActorContext,
} from './firebase/erpService';
import type {
  AppRoute,
  AuditLog,
  CashTransaction,
  Customer,
  CustomerPayment,
  DailyClosing,
  ExchangeRateRecord,
  Expense,
  Product,
  ProductPriceHistory,
  Purchase,
  Sale,
  SaleReturn,
  StockMovement,
  StoreSettings,
  Supplier,
  SupplierPayment,
  UserProfile,
  UserRole,
} from './types/erp';
import { formatNumber, ROLE_LABELS } from './utils/formatters';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { LoginView } from './components/LoginView';
import { AuditUsersView } from './components/views/AuditUsersView';
import { CustomersView } from './components/views/CustomersView';
import { DashboardView } from './components/views/DashboardView';
import { ExchangeRatesView } from './components/views/ExchangeRatesView';
import { ExpensesCashView } from './components/views/ExpensesCashView';
import { InventoryView } from './components/views/InventoryView';
import { POSView } from './components/views/POSView';
import { ProductsView } from './components/views/ProductsView';
import { PurchasesView } from './components/views/PurchasesView';
import { ReportsView } from './components/views/ReportsView';
import { SalesReturnsView } from './components/views/SalesReturnsView';
import { SettingsView } from './components/views/SettingsView';
import { SuppliersView } from './components/views/SuppliersView';

interface NavItem {
  id: AppRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'لوحة التحكم', icon: LayoutDashboard, roles: ['admin', 'sales', 'inventory'] },
  { id: 'pos', label: 'نقطة البيع POS', icon: ShoppingCart, roles: ['admin', 'sales'] },
  { id: 'products', label: 'المنتجات', icon: Package, roles: ['admin', 'sales', 'inventory'] },
  { id: 'inventory', label: 'المخزون والحركات', icon: Boxes, roles: ['admin', 'inventory'] },
  { id: 'purchases', label: 'المشتريات', icon: ShoppingBag, roles: ['admin', 'inventory'] },
  { id: 'suppliers', label: 'الموردون', icon: Truck, roles: ['admin', 'inventory'] },
  { id: 'customers', label: 'الزبائن والذمم', icon: Users, roles: ['admin', 'sales'] },
  { id: 'sales_returns', label: 'المبيعات والمرتجعات', icon: FileText, roles: ['admin', 'sales'] },
  { id: 'exchange_rates', label: 'سعر صرف الدولار', icon: DollarSign, roles: ['admin', 'sales', 'inventory'] },
  { id: 'expenses_cash', label: 'المصروفات والصندوق', icon: Wallet, roles: ['admin'] },
  { id: 'reports', label: 'التقارير المالية', icon: BarChart3, roles: ['admin'] },
  { id: 'audit_users', label: 'المستخدمون والتدقيق', icon: Shield, roles: ['admin'] },
  { id: 'settings', label: 'الإعدادات العامة', icon: Settings, roles: ['admin'] },
];

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  const [route, setRoute] = useState<AppRoute>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [dataLoading, setDataLoading] = useState(false);

  // Store state hydrated from Firestore
  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [priceHistory, setPriceHistory] = useState<ProductPriceHistory[]>([]);
  const [exchangeRates, setExchangeRates] = useState<ExchangeRateRecord[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [supplierPayments, setSupplierPayments] = useState<SupplierPayment[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerPayments, setCustomerPayments] = useState<CustomerPayment[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [returns, setReturns] = useState<SaleReturn[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [cashTransactions, setCashTransactions] = useState<CashTransaction[]>([]);
  const [dailyClosings, setDailyClosings] = useState<DailyClosing[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);

  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  const notify = useCallback((msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 3800);
  }, []);

  // Boot Firestore connection check once
  useEffect(() => {
    testConnection().catch(() => undefined);
  }, []);

  // Ctrl/Cmd + K shortcut for global search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Auth listener & profile hydration
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthError('');
      if (!user) {
        setUserProfile(null);
        setAuthReady(true);
        return;
      }

      try {
        const userRef = doc(db, 'users', user.uid);
        const snap = await getDoc(userRef);
        const isBootstrap =
          user.emailVerified &&
          (user.email || '').toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();

        if (!snap.exists()) {
          const initialProfile = {
            uid: user.uid,
            email: (user.email || '').slice(0, 200),
            displayName: (user.displayName || user.email?.split('@')[0] || 'مستخدم').slice(0, 120),
            role: (isBootstrap ? 'admin' : 'sales') as UserRole,
            active: isBootstrap,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          await setDoc(userRef, initialProfile);
          setUserProfile({ id: user.uid, ...initialProfile });
        } else {
          const data = snap.data() as Omit<UserProfile, 'id'>;
          setUserProfile({
            id: snap.id,
            ...data,
            role: isBootstrap ? 'admin' : data.role,
            active: isBootstrap ? true : data.active,
          });
        }
      } catch (err) {
        console.error('Auth profile error:', err);
        setAuthError('تعذر تحميل صلاحيات الحساب من قاعدة البيانات.');
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, []);

  const refreshData = useCallback(async (profileOverride?: UserProfile | null) => {
    const activeProfile = profileOverride ?? userProfile;
    if (!activeProfile || !activeProfile.active) return;

    setDataLoading(true);
    try {
      const role = activeProfile.role;
      const [s, prods, rates, movs] = await Promise.all([
        loadSettings(),
        loadProducts(),
        loadExchangeRates(),
        loadStockMovements(),
      ]);
      setSettings(s);
      setProducts(prods);
      setExchangeRates(rates);
      setStockMovements(movs);

      if (role === 'admin' || role === 'sales') {
        const [custs, cpays, sls, rets, txs] = await Promise.all([
          loadCustomers(),
          loadCustomerPayments(),
          loadSales(),
          loadReturns(),
          loadCashTransactions(),
        ]);
        setCustomers(custs);
        setCustomerPayments(cpays);
        setSales(sls);
        setReturns(rets);
        setCashTransactions(txs);
      }

      if (role === 'admin' || role === 'inventory') {
        const [sups, purs] = await Promise.all([loadSuppliers(), loadPurchases()]);
        setSuppliers(sups);
        setPurchases(purs);
      }

      if (role === 'admin') {
        const [ph, spays, exps, closings, logs, usrs] = await Promise.all([
          loadPriceHistory(),
          loadSupplierPayments(),
          loadExpenses(),
          loadDailyClosings(),
          loadAuditLogs(),
          loadUsers(),
        ]);
        setPriceHistory(ph);
        setSupplierPayments(spays);
        setExpenses(exps);
        setDailyClosings(closings);
        setAuditLogs(logs);
        setUsers(usrs);
      }
    } catch (err) {
      console.error('Data load error:', err);
      notify('حدث خطأ أثناء تحديث البيانات من الخادم.', 'error');
    } finally {
      setDataLoading(false);
    }
  }, [userProfile, notify]);

  useEffect(() => {
    if (authReady && userProfile?.active) {
      refreshData(userProfile);
    }
  }, [authReady, userProfile?.uid, userProfile?.active, userProfile?.role]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSignIn = async () => {
    setAuthLoading(true);
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.error(err);
      setAuthError('تم إلغاء تسجيل الدخول أو تعذر الاتصال بحساب Google.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setUserProfile(null);
    setRoute('dashboard');
  };

  const actor: ActorContext | null = useMemo(() => {
    if (!userProfile) return null;
    return {
      uid: userProfile.uid,
      displayName: userProfile.displayName,
      role: userProfile.role,
    };
  }, [userProfile]);

  const currentExchangeRate = settings?.defaultExchangeRate || exchangeRates[0]?.rate || 1500;

  const visibleNavItems = useMemo(
    () => NAV_ITEMS.filter((item) => userProfile && item.roles.includes(userProfile.role)),
    [userProfile],
  );

  // Loading gate
  if (!authReady) {
    return (
      <div className="min-h-screen bg-obsidian-950 flex items-center justify-center text-white" dir="rtl">
        <div className="text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-red-600 flex items-center justify-center font-extrabold text-xl mx-auto">
            RL
          </div>
          <p className="text-sm text-slate-400">جارٍ تشغيل نظام RED LINE...</p>
        </div>
      </div>
    );
  }

  // Unauthenticated gate
  if (!firebaseUser || !userProfile) {
    return (
      <LoginView
        onSignIn={handleSignIn}
        loading={authLoading}
        error={authError}
      />
    );
  }

  // Pending admin approval gate for non-bootstrap users
  if (!userProfile.active) {
    return (
      <LoginView
        onSignIn={handleSignIn}
        pendingApprovalEmail={userProfile.email}
        onSignOut={handleSignOut}
      />
    );
  }

  const backupPayload = {
    exportedAt: new Date().toISOString(),
    settings,
    products,
    exchangeRates,
    suppliers,
    supplierPayments,
    purchases,
    customers,
    customerPayments,
    sales,
    returns,
    stockMovements,
    expenses,
    cashTransactions,
    dailyClosings,
  };

  return (
    <div className="min-h-screen bg-[#f4f5f7] text-slate-950 flex" dir="rtl">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col bg-obsidian-950 text-white border-l border-obsidian-800 shrink-0 transition-all duration-200 sticky top-0 h-screen no-print ${
          sidebarCollapsed ? 'w-[76px]' : 'w-[258px]'
        }`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-obsidian-800">
          {!sidebarCollapsed && (
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-red-600 flex items-center justify-center font-extrabold text-sm shrink-0">
                RL
              </div>
              <div className="truncate">
                <div className="text-sm font-extrabold tracking-wide leading-tight">RED LINE</div>
                <div className="text-[11px] text-slate-400">نظام إدارة المتجر</div>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? 'توسيع القائمة' : 'طي القائمة'}
            className="w-8 h-8 rounded-lg hover:bg-obsidian-800 flex items-center justify-center text-slate-400 hover:text-white mx-auto cursor-pointer"
          >
            {sidebarCollapsed ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = route === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setRoute(item.id)}
                title={sidebarCollapsed ? item.label : undefined}
                className={`w-full h-10 px-3 rounded-lg flex items-center gap-3 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-red-600 text-white'
                    : 'text-slate-300 hover:bg-obsidian-800 hover:text-white'
                } ${sidebarCollapsed ? 'justify-center px-0' : ''}`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-obsidian-800 space-y-2">
          {!sidebarCollapsed && (
            <div className="px-2 py-1.5">
              <div className="text-xs font-bold text-white truncate">{userProfile.displayName}</div>
              <div className="text-[11px] text-slate-400">{ROLE_LABELS[userProfile.role]}</div>
            </div>
          )}
          <button
            type="button"
            onClick={handleSignOut}
            className={`w-full h-9 rounded-lg text-slate-400 hover:text-red-400 hover:bg-obsidian-800 flex items-center gap-2 text-xs font-semibold transition-colors cursor-pointer ${
              sidebarCollapsed ? 'justify-center' : 'px-3'
            }`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!sidebarCollapsed && <span>تسجيل الخروج</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print" dir="rtl">
          <div className="fixed inset-0 bg-black/60" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative w-72 max-w-[82vw] bg-obsidian-950 text-white h-full flex flex-col p-4 z-10">
            <div className="flex items-center justify-between pb-4 mb-3 border-b border-obsidian-800">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-red-600 flex items-center justify-center font-extrabold text-sm">RL</div>
                <span className="font-extrabold text-sm">RED LINE</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="إغلاق القائمة"
                className="p-2 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto space-y-1">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const active = route === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setRoute(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full h-11 px-3 rounded-lg flex items-center gap-3 text-sm font-bold ${
                      active ? 'bg-red-600 text-white' : 'text-slate-300 hover:bg-obsidian-800'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <button
              type="button"
              onClick={handleSignOut}
              className="mt-4 h-11 rounded-lg border border-slate-700 text-slate-300 text-sm font-semibold flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4" /> تسجيل الخروج
            </button>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="فتح القائمة"
              className="lg:hidden w-10 h-10 rounded-lg border border-slate-200 flex items-center justify-center text-slate-700"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="font-extrabold text-sm sm:text-base text-slate-950 whitespace-nowrap truncate">
              {NAV_ITEMS.find((n) => n.id === route)?.label}
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="h-9 px-3 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs text-slate-600 flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Search className="w-4 h-4" />
              <span className="hidden sm:inline">بحث شامل</span>
            </button>

            <button
              type="button"
              onClick={() => setRoute('exchange_rates')}
              className="hidden md:flex h-9 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-mono font-bold text-slate-900 items-center gap-1.5 whitespace-nowrap tabular-nums cursor-pointer"
            >
              <span>$1 = {formatNumber(currentExchangeRate)}</span>
            </button>

            <button
              type="button"
              onClick={() => refreshData()}
              disabled={dataLoading}
              aria-label="تحديث البيانات"
              className="w-9 h-9 rounded-lg border border-slate-200 hover:bg-slate-100 flex items-center justify-center text-slate-600 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${dataLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </header>

        {/* Active View */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1600px] w-full mx-auto">
          {route === 'dashboard' && actor && (
            <DashboardView
              role={userProfile.role}
              products={products}
              sales={sales}
              returns={returns}
              purchases={purchases}
              expenses={expenses}
              customers={customers}
              suppliers={suppliers}
              cashTransactions={cashTransactions}
              currentExchangeRate={currentExchangeRate}
              isSeeded={Boolean(settings?.seeded)}
              onSeedStarter={async () => {
                await seedStarterCatalog(actor);
                notify('تم تحميل البيانات التجريبية الأولية بنجاح.');
                await refreshData();
              }}
              onNavigate={setRoute}
            />
          )}
          {route === 'pos' && actor && (
            <POSView
              role={userProfile.role}
              actor={actor}
              products={products}
              customers={customers}
              settings={settings}
              onRefresh={refreshData}
              notify={notify}
            />
          )}
          {route === 'products' && actor && (
            <ProductsView
              role={userProfile.role}
              actor={actor}
              products={products}
              priceHistory={priceHistory}
              suppliers={suppliers}
              currentExchangeRate={currentExchangeRate}
              barcodeFormat={settings?.barcodeFormat || 'CODE128'}
              onRefresh={refreshData}
              notify={notify}
            />
          )}
          {route === 'inventory' && actor && (
            <InventoryView
              role={userProfile.role}
              actor={actor}
              products={products}
              movements={stockMovements}
              onRefresh={refreshData}
              notify={notify}
            />
          )}
          {route === 'purchases' && actor && (
            <PurchasesView
              actor={actor}
              products={products}
              suppliers={suppliers}
              purchases={purchases}
              currentExchangeRate={currentExchangeRate}
              onRefresh={refreshData}
              notify={notify}
            />
          )}
          {route === 'suppliers' && actor && (
            <SuppliersView
              actor={actor}
              suppliers={suppliers}
              purchases={purchases}
              supplierPayments={supplierPayments}
              onRefresh={refreshData}
              notify={notify}
            />
          )}
          {route === 'customers' && actor && (
            <CustomersView
              actor={actor}
              customers={customers}
              sales={sales}
              customerPayments={customerPayments}
              onRefresh={refreshData}
              notify={notify}
            />
          )}
          {route === 'sales_returns' && actor && (
            <SalesReturnsView
              role={userProfile.role}
              actor={actor}
              sales={sales}
              returns={returns}
              settings={settings}
              onRefresh={refreshData}
              notify={notify}
            />
          )}
          {route === 'exchange_rates' && actor && (
            <ExchangeRatesView
              actor={actor}
              isAdmin={userProfile.role === 'admin'}
              currentRate={currentExchangeRate}
              rates={exchangeRates}
              purchases={purchases}
              onRefresh={refreshData}
              notify={notify}
            />
          )}
          {route === 'expenses_cash' && actor && userProfile.role === 'admin' && (
            <ExpensesCashView
              actor={actor}
              expenses={expenses}
              cashTransactions={cashTransactions}
              dailyClosings={dailyClosings}
              onRefresh={refreshData}
              notify={notify}
            />
          )}
          {route === 'reports' && userProfile.role === 'admin' && (
            <ReportsView
              products={products}
              sales={sales}
              returns={returns}
              expenses={expenses}
              customers={customers}
              suppliers={suppliers}
              cashTransactions={cashTransactions}
            />
          )}
          {route === 'audit_users' && actor && userProfile.role === 'admin' && (
            <AuditUsersView
              actor={actor}
              users={users}
              auditLogs={auditLogs}
              onRefresh={refreshData}
              notify={notify}
            />
          )}
          {route === 'settings' && actor && userProfile.role === 'admin' && (
            <SettingsView
              actor={actor}
              settings={settings}
              backupPayload={backupPayload}
              onRefresh={refreshData}
              notify={notify}
            />
          )}
        </main>
      </div>

      {/* Global Search */}
      <GlobalSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onNavigate={setRoute}
        products={products}
        sales={sales}
        purchases={purchases}
        customers={customers}
        suppliers={suppliers}
        stockMovements={stockMovements}
      />

      {/* Live Feedback Toast */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 left-5 z-50 px-5 py-3 rounded-xl text-sm font-bold shadow-xl border no-print ${
            toast.type === 'error'
              ? 'bg-red-600 text-white border-red-700'
              : 'bg-obsidian-950 text-white border-obsidian-800'
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}
