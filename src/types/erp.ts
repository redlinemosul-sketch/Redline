export type UserRole = 'admin' | 'sales' | 'inventory';

export type Currency = 'IQD' | 'USD';

export type PaymentMethod = 'cash' | 'card' | 'transfer' | 'credit';

export type SaleType = 'retail' | 'wholesale';

export type SaleStatus = 'completed' | 'partial_return' | 'returned' | 'cancelled';

export type StockMovementType =
  | 'purchase_in'
  | 'manual_in'
  | 'sale_out'
  | 'manual_out'
  | 'adjustment'
  | 'damaged'
  | 'return_restock'
  | 'return_damaged'
  | 'transfer';

export type CashTransactionType =
  | 'opening'
  | 'cash_sale'
  | 'debt_collection'
  | 'cash_purchase'
  | 'supplier_payment'
  | 'expense'
  | 'refund'
  | 'withdrawal'
  | 'deposit';

export interface RolePermissions {
  canViewCost?: boolean;
  canEditPrices?: boolean;
  canApproveBelowCost?: boolean;
  canManageReturns?: boolean;
  canExportReports?: boolean;
}

export interface UserProfile {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  active: boolean;
  permissions?: RolePermissions;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TieredPrice {
  minQty: number;
  priceIQD: number;
  label?: string;
}

export interface Product {
  id: string;
  nameAr: string;
  nameEn?: string;
  sku: string;
  barcode?: string;
  category: string;
  subCategory?: string;
  brand?: string;
  manufacturer?: string;
  description?: string;
  unit: string;
  pcsPerCarton?: number;
  purchasePrice?: number;
  purchaseCurrency?: Currency;
  exchangeRateUsed?: number;
  unitCostIQD: number;
  retailPriceIQD: number;
  wholesalePriceIQD: number;
  tieredPrices?: TieredPrice[];
  minStock: number;
  currentQty: number;
  reservedQty?: number;
  totalPurchased?: number;
  totalSold?: number;
  totalReturned?: number;
  supplierId?: string;
  supplierName?: string;
  storageLocation?: string;
  notes?: string;
  imageUrl?: string;
  archived: boolean;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProductPriceHistory {
  id: string;
  productId: string;
  productName: string;
  oldCostIQD: number;
  newCostIQD: number;
  oldRetailIQD: number;
  newRetailIQD: number;
  oldWholesaleIQD: number;
  newWholesaleIQD: number;
  reason?: string;
  changedByUid: string;
  changedByName: string;
  createdAt?: unknown;
}

export interface ExchangeRateRecord {
  id: string;
  rate: number;
  notes?: string;
  setByUid: string;
  setByName: string;
  createdAt?: unknown;
}

export interface Supplier {
  id: string;
  name: string;
  phone?: string;
  address?: string;
  totalPurchasesIQD: number;
  totalPaidIQD: number;
  balanceIQD: number;
  notes?: string;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SupplierPayment {
  id: string;
  supplierId: string;
  supplierName: string;
  amountIQD: number;
  paymentMethod: 'cash' | 'transfer' | 'card';
  notes?: string;
  createdByUid: string;
  createdByName: string;
  createdAt?: unknown;
}

export interface PurchaseItem {
  productId: string;
  productName: string;
  barcode?: string;
  qty: number;
  unitPriceForeign: number;
  baseUnitCostIQD: number;
  allocatedExtraCostPerUnitIQD: number;
  finalUnitCostIQD: number;
  lineTotalIQD: number;
}

export interface Purchase {
  id: string;
  invoiceNumber: string;
  supplierId: string;
  supplierName: string;
  currency: Currency;
  exchangeRateUsed: number;
  subtotalForeign?: number;
  subtotalIQD: number;
  discountIQD?: number;
  shippingIQD?: number;
  customsIQD?: number;
  otherFeesIQD?: number;
  totalIQD: number;
  paidIQD: number;
  remainingIQD: number;
  paymentMethod: 'cash' | 'transfer' | 'credit';
  items: PurchaseItem[];
  notes?: string;
  createdByUid: string;
  createdByName: string;
  createdAt?: unknown;
}

export interface Customer {
  id: string;
  name: string;
  phone?: string;
  address?: string;
  customerType: SaleType;
  totalPurchasesIQD: number;
  totalPaidIQD: number;
  balanceIQD: number;
  notes?: string;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CustomerPayment {
  id: string;
  customerId: string;
  customerName: string;
  amountIQD: number;
  paymentMethod: 'cash' | 'transfer' | 'card';
  notes?: string;
  createdByUid: string;
  createdByName: string;
  createdAt?: unknown;
}

export interface SaleItem {
  productId: string;
  productName: string;
  sku?: string;
  barcode?: string;
  qty: number;
  unitPriceIQD: number;
  originalUnitPriceIQD: number;
  costSnapshotIQD: number;
  discountIQD: number;
  lineTotalIQD: number;
  lineCOGS: number;
  lineProfitIQD: number;
  returnedQty?: number;
}

export interface Sale {
  id: string;
  invoiceNumber: string;
  saleType: SaleType;
  customerId?: string;
  customerName: string;
  paymentMethod: PaymentMethod;
  status: SaleStatus;
  items: SaleItem[];
  subtotalIQD: number;
  itemDiscountTotalIQD?: number;
  invoiceDiscountIQD?: number;
  totalIQD: number;
  paidIQD: number;
  remainingIQD: number;
  totalCOGS: number;
  grossProfitIQD: number;
  returnedAmountIQD?: number;
  belowCostApprovedBy?: string;
  notes?: string;
  saleDate: string; // YYYY-MM-DD
  createdByUid: string;
  createdByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ReturnItem {
  productId: string;
  productName: string;
  qty: number;
  unitPriceIQD: number;
  costSnapshotIQD: number;
  condition: 'good' | 'damaged';
  refundAmountIQD: number;
  cogsReversedIQD: number;
}

export interface SaleReturn {
  id: string;
  returnNumber: string;
  saleId: string;
  saleInvoiceNumber: string;
  customerId?: string;
  customerName: string;
  items: ReturnItem[];
  refundTotalIQD: number;
  cogsReversedIQD: number;
  profitReversedIQD: number;
  refundMethod: 'cash' | 'credit_balance' | 'transfer';
  reason: string;
  returnDate: string; // YYYY-MM-DD
  createdByUid: string;
  createdByName: string;
  createdAt?: unknown;
}

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  type: StockMovementType;
  qtyChange: number;
  previousQty: number;
  newQty: number;
  unitCostIQD: number;
  fromLocation?: string;
  toLocation?: string;
  referenceType?: string;
  referenceId?: string;
  reason: string;
  createdByUid: string;
  createdByName: string;
  createdAt?: unknown;
}

export interface Expense {
  id: string;
  category: string;
  amountIQD: number;
  description: string;
  paymentMethod: 'cash' | 'card' | 'transfer';
  expenseDate: string; // YYYY-MM-DD
  createdByUid: string;
  createdByName: string;
  createdAt?: unknown;
}

export interface CashTransaction {
  id: string;
  type: CashTransactionType;
  amountIQD: number;
  signedAmountIQD: number;
  referenceId?: string;
  description: string;
  txDate: string; // YYYY-MM-DD
  createdByUid: string;
  createdByName: string;
  createdAt?: unknown;
}

export interface DailyClosing {
  id: string;
  closingDate: string;
  openingBalanceIQD: number;
  cashSalesIQD?: number;
  debtCollectionsIQD?: number;
  cashPurchasesIQD?: number;
  expensesIQD?: number;
  refundsIQD?: number;
  withdrawalsIQD?: number;
  expectedBalanceIQD: number;
  actualCountedIQD: number;
  varianceIQD: number;
  notes?: string;
  closedByUid: string;
  closedByName: string;
  createdAt?: unknown;
}

export interface AuditLog {
  id: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  oldValue?: string;
  newValue?: string;
  createdAt?: unknown;
}

export interface StoreSettings {
  storeName: string;
  phone?: string;
  address?: string;
  baseCurrency: 'IQD';
  secondaryCurrency: 'USD';
  defaultExchangeRate: number;
  costingMethod: 'moving_weighted_average';
  defaultMinStock: number;
  invoiceHeaderNote?: string;
  invoiceFooterNote?: string;
  paperSize: '80mm' | 'A4';
  barcodeFormat: 'CODE128' | 'EAN13';
  seeded?: boolean;
  updatedAt?: unknown;
}

export interface AIRecognizedProduct {
  nameAr?: string;
  nameEn?: string;
  brand?: string;
  category?: string;
  packageSize?: string;
  modelNumber?: string;
  barcode?: string;
  description?: string;
  confidenceNote?: string;
}

export type AppRoute =
  | 'dashboard'
  | 'pos'
  | 'products'
  | 'inventory'
  | 'purchases'
  | 'suppliers'
  | 'customers'
  | 'sales_returns'
  | 'exchange_rates'
  | 'expenses_cash'
  | 'reports'
  | 'audit_users'
  | 'settings';
