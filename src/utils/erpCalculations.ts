import type {
  CashTransaction,
  Currency,
  Expense,
  Product,
  PurchaseItem,
  ReturnItem,
  Sale,
  SaleItem,
  SaleReturn,
  SaleType,
} from '../types/erp';

/** Round monetary IQD figures cleanly to nearest integer dinar */
export function roundIQD(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value);
}

/**
 * Convert a unit price in USD or IQD to IQD using an explicit frozen exchange rate.
 * Example: 10 USD * 1,500 IQD = 15,000 IQD
 */
export function convertToIQD(amount: number, currency: Currency, exchangeRate: number): number {
  const safeAmount = Math.max(0, Number(amount) || 0);
  if (currency === 'IQD') return roundIQD(safeAmount);
  const safeRate = Math.max(1, Number(exchangeRate) || 1);
  return roundIQD(safeAmount * safeRate);
}

/**
 * Calculate landed unit costs for a purchase invoice by allocating
 * shipping, customs, and other extra fees proportionally by line subtotal,
 * and subtracting any invoice discount proportionally.
 */
export interface PurchaseCostInputLine {
  productId: string;
  productName: string;
  barcode?: string;
  qty: number;
  unitPriceForeign: number;
}

export interface PurchaseCostResult {
  items: PurchaseItem[];
  subtotalForeign: number;
  subtotalIQD: number;
  extraCostsIQD: number;
  discountIQD: number;
  totalIQD: number;
}

export function calculatePurchaseLandedCosts(params: {
  lines: PurchaseCostInputLine[];
  currency: Currency;
  exchangeRate: number;
  discountIQD?: number;
  shippingIQD?: number;
  customsIQD?: number;
  otherFeesIQD?: number;
}): PurchaseCostResult {
  const {
    lines,
    currency,
    exchangeRate,
    discountIQD = 0,
    shippingIQD = 0,
    customsIQD = 0,
    otherFeesIQD = 0,
  } = params;

  const extraCostsIQD =
    Math.max(0, Number(shippingIQD) || 0) +
    Math.max(0, Number(customsIQD) || 0) +
    Math.max(0, Number(otherFeesIQD) || 0);
  const safeDiscount = Math.max(0, Number(discountIQD) || 0);

  const subtotalForeign = lines.reduce(
    (sum, line) => sum + Math.max(0, line.qty) * Math.max(0, line.unitPriceForeign),
    0,
  );
  const baseLines = lines.map((line) => {
    const qty = Math.max(0, Number(line.qty) || 0);
    const unitForeign = Math.max(0, Number(line.unitPriceForeign) || 0);
    const baseUnitCostIQD = convertToIQD(unitForeign, currency, exchangeRate);
    const baseLineTotalIQD = roundIQD(baseUnitCostIQD * qty);
    return { line, qty, unitForeign, baseUnitCostIQD, baseLineTotalIQD };
  });

  const subtotalIQD = baseLines.reduce((sum, l) => sum + l.baseLineTotalIQD, 0);
  const netAdjustment = extraCostsIQD - safeDiscount;

  const items: PurchaseItem[] = baseLines.map(({ line, qty, unitForeign, baseUnitCostIQD, baseLineTotalIQD }) => {
    const share = subtotalIQD > 0 ? baseLineTotalIQD / subtotalIQD : qty > 0 ? 1 / Math.max(1, baseLines.length) : 0;
    const allocatedLineAdj = roundIQD(netAdjustment * share);
    const allocatedExtraCostPerUnitIQD = qty > 0 ? roundIQD(allocatedLineAdj / qty) : 0;
    const lineTotalIQD = Math.max(0, baseLineTotalIQD + allocatedLineAdj);
    const finalUnitCostIQD = qty > 0 ? roundIQD(lineTotalIQD / qty) : baseUnitCostIQD;

    return {
      productId: line.productId,
      productName: line.productName,
      barcode: line.barcode || '',
      qty,
      unitPriceForeign: unitForeign,
      baseUnitCostIQD,
      allocatedExtraCostPerUnitIQD,
      finalUnitCostIQD,
      lineTotalIQD,
    };
  });

  const totalIQD = Math.max(0, subtotalIQD + extraCostsIQD - safeDiscount);

  return {
    items,
    subtotalForeign: Number(subtotalForeign.toFixed(2)),
    subtotalIQD,
    extraCostsIQD,
    discountIQD: safeDiscount,
    totalIQD,
  };
}

/**
 * Moving Weighted Average Cost (MWAC) formula:
 * ((currentQty * currentUnitCost) + (incomingQty * incomingUnitCost)) / (currentQty + incomingQty)
 */
export function calculateMovingWeightedAverageCost(
  currentQty: number,
  currentUnitCostIQD: number,
  incomingQty: number,
  incomingUnitCostIQD: number,
): number {
  const safeCurrentQty = Math.max(0, Number(currentQty) || 0);
  const safeIncomingQty = Math.max(0, Number(incomingQty) || 0);
  const totalQty = safeCurrentQty + safeIncomingQty;
  if (totalQty <= 0) return roundIQD(Math.max(0, incomingUnitCostIQD));
  if (safeCurrentQty === 0) return roundIQD(Math.max(0, incomingUnitCostIQD));

  const totalValue =
    safeCurrentQty * Math.max(0, currentUnitCostIQD) +
    safeIncomingQty * Math.max(0, incomingUnitCostIQD);
  return roundIQD(totalValue / totalQty);
}

/**
 * Resolve effective unit price for a product based on sale type & tiered quantity pricing.
 * Tiered prices are sorted descending by minQty so highest matching tier applies.
 */
export function resolveUnitPrice(
  product: Pick<Product, 'retailPriceIQD' | 'wholesalePriceIQD' | 'tieredPrices'>,
  qty: number,
  saleType: SaleType,
): number {
  const safeQty = Math.max(1, Number(qty) || 1);
  if (Array.isArray(product.tieredPrices) && product.tieredPrices.length > 0) {
    const sorted = [...product.tieredPrices]
      .filter((t) => Number(t.minQty) > 0 && Number(t.priceIQD) >= 0)
      .sort((a, b) => Number(b.minQty) - Number(a.minQty));
    const matchedTier = sorted.find((t) => safeQty >= Number(t.minQty));
    if (matchedTier) {
      return roundIQD(matchedTier.priceIQD);
    }
  }
  return saleType === 'wholesale'
    ? roundIQD(product.wholesalePriceIQD)
    : roundIQD(product.retailPriceIQD);
}

/**
 * Compute authoritative POS sale totals, COGS snapshot, gross profit, and below-cost warnings.
 */
export interface SaleDraftLine {
  product: Product;
  qty: number;
  unitPriceIQD: number;
  discountIQD?: number;
}

export interface SaleCalculationResult {
  items: SaleItem[];
  subtotalIQD: number;
  itemDiscountTotalIQD: number;
  invoiceDiscountIQD: number;
  totalIQD: number;
  totalCOGS: number;
  grossProfitIQD: number;
  belowCostProductIds: string[];
}

export function calculateSaleTotals(
  draftLines: SaleDraftLine[],
  invoiceDiscountIQD = 0,
  saleType: SaleType = 'retail',
): SaleCalculationResult {
  const belowCostProductIds: string[] = [];

  const items: SaleItem[] = draftLines.map((line) => {
    const qty = Math.max(1, Number(line.qty) || 1);
    const unitPrice = roundIQD(Math.max(0, Number(line.unitPriceIQD) || 0));
    const originalUnitPriceIQD = resolveUnitPrice(line.product, qty, saleType);
    const costSnapshotIQD = roundIQD(Math.max(0, Number(line.product.unitCostIQD) || 0));
    const rawLineSubtotal = unitPrice * qty;
    const discountIQD = Math.min(rawLineSubtotal, roundIQD(Math.max(0, Number(line.discountIQD) || 0)));
    const lineTotalIQD = Math.max(0, rawLineSubtotal - discountIQD);
    const lineCOGS = roundIQD(costSnapshotIQD * qty);
    const lineProfitIQD = lineTotalIQD - lineCOGS;

    if (qty > 0 && lineTotalIQD / qty < costSnapshotIQD) {
      belowCostProductIds.push(line.product.id);
    }

    return {
      productId: line.product.id,
      productName: line.product.nameAr,
      sku: line.product.sku,
      barcode: line.product.barcode || '',
      qty,
      unitPriceIQD: unitPrice,
      originalUnitPriceIQD,
      costSnapshotIQD,
      discountIQD,
      lineTotalIQD,
      lineCOGS,
      lineProfitIQD,
      returnedQty: 0,
    };
  });

  const subtotalIQD = items.reduce((s, i) => s + i.unitPriceIQD * i.qty, 0);
  const itemDiscountTotalIQD = items.reduce((s, i) => s + i.discountIQD, 0);
  const afterItemDiscounts = Math.max(0, subtotalIQD - itemDiscountTotalIQD);
  const safeInvoiceDiscount = Math.min(afterItemDiscounts, roundIQD(Math.max(0, Number(invoiceDiscountIQD) || 0)));
  const totalIQD = Math.max(0, afterItemDiscounts - safeInvoiceDiscount);
  const totalCOGS = items.reduce((s, i) => s + i.lineCOGS, 0);
  const grossProfitIQD = totalIQD - totalCOGS;

  return {
    items,
    subtotalIQD,
    itemDiscountTotalIQD,
    invoiceDiscountIQD: safeInvoiceDiscount,
    totalIQD,
    totalCOGS,
    grossProfitIQD,
    belowCostProductIds,
  };
}

/**
 * Calculate return financial reversal accurately from original sale snapshot.
 */
export function calculateSaleReturn(
  sale: Sale,
  returnLines: { productId: string; qty: number; condition: 'good' | 'damaged' }[],
): {
  items: ReturnItem[];
  refundTotalIQD: number;
  cogsReversedIQD: number;
  profitReversedIQD: number;
  newStatus: Sale['status'];
} {
  const items: ReturnItem[] = [];
  let refundTotalIQD = 0;
  let cogsReversedIQD = 0;

  for (const rl of returnLines) {
    const saleItem = sale.items.find((i) => i.productId === rl.productId);
    if (!saleItem) continue;
    const alreadyReturned = Number(saleItem.returnedQty) || 0;
    const maxReturnable = Math.max(0, saleItem.qty - alreadyReturned);
    const qty = Math.min(maxReturnable, Math.max(0, Number(rl.qty) || 0));
    if (qty <= 0) continue;

    // Effective unit price after line discount
    const effectiveUnitSalePrice = saleItem.qty > 0 ? saleItem.lineTotalIQD / saleItem.qty : saleItem.unitPriceIQD;
    const refundAmountIQD = roundIQD(effectiveUnitSalePrice * qty);
    // Only restockable items recover inventory value in COGS reversal; damaged items stay as cost loss
    const itemCOGS = roundIQD(saleItem.costSnapshotIQD * qty);
    const cogsForReversal = rl.condition === 'good' ? itemCOGS : 0;

    items.push({
      productId: saleItem.productId,
      productName: saleItem.productName,
      qty,
      unitPriceIQD: roundIQD(effectiveUnitSalePrice),
      costSnapshotIQD: saleItem.costSnapshotIQD,
      condition: rl.condition,
      refundAmountIQD,
      cogsReversedIQD: cogsForReversal,
    });

    refundTotalIQD += refundAmountIQD;
    cogsReversedIQD += cogsForReversal;
  }

  const profitReversedIQD = refundTotalIQD - cogsReversedIQD;

  // Determine resulting sale status
  const returnedMap = new Map<string, number>();
  for (const item of items) {
    returnedMap.set(item.productId, (returnedMap.get(item.productId) || 0) + item.qty);
  }
  const allReturned = sale.items.every((si) => {
    const prev = Number(si.returnedQty) || 0;
    const now = returnedMap.get(si.productId) || 0;
    return prev + now >= si.qty;
  });

  const newStatus: Sale['status'] = allReturned ? 'returned' : 'partial_return';
  return {
    items,
    refundTotalIQD,
    cogsReversedIQD,
    profitReversedIQD,
    newStatus,
  };
}

/**
 * Validate barcode uniqueness across non-archived products.
 */
export function hasDuplicateBarcode(
  products: Pick<Product, 'id' | 'barcode' | 'archived'>[],
  barcode: string,
  excludeProductId?: string,
): Product['id'] | null {
  const normalized = barcode.trim();
  if (!normalized) return null;
  const found = products.find(
    (p) => p.id !== excludeProductId && !p.archived && (p.barcode || '').trim() === normalized,
  );
  return found ? found.id : null;
}

/**
 * Aggregate cash drawer summary for a specific date range (or all transactions).
 * Ensures credit sales are NEVER counted as cash in drawer.
 */
export interface CashDrawerSummary {
  openingBalanceIQD: number;
  cashSalesIQD: number;
  debtCollectionsIQD: number;
  depositsIQD: number;
  cashPurchasesIQD: number;
  supplierPaymentsIQD: number;
  expensesIQD: number;
  refundsIQD: number;
  withdrawalsIQD: number;
  expectedBalanceIQD: number;
}

export function calculateCashDrawerSummary(transactions: CashTransaction[]): CashDrawerSummary {
  const summary: CashDrawerSummary = {
    openingBalanceIQD: 0,
    cashSalesIQD: 0,
    debtCollectionsIQD: 0,
    depositsIQD: 0,
    cashPurchasesIQD: 0,
    supplierPaymentsIQD: 0,
    expensesIQD: 0,
    refundsIQD: 0,
    withdrawalsIQD: 0,
    expectedBalanceIQD: 0,
  };

  for (const tx of transactions) {
    const amt = Math.max(0, Number(tx.amountIQD) || 0);
    switch (tx.type) {
      case 'opening':
        summary.openingBalanceIQD += amt;
        break;
      case 'cash_sale':
        summary.cashSalesIQD += amt;
        break;
      case 'debt_collection':
        summary.debtCollectionsIQD += amt;
        break;
      case 'deposit':
        summary.depositsIQD += amt;
        break;
      case 'cash_purchase':
        summary.cashPurchasesIQD += amt;
        break;
      case 'supplier_payment':
        summary.supplierPaymentsIQD += amt;
        break;
      case 'expense':
        summary.expensesIQD += amt;
        break;
      case 'refund':
        summary.refundsIQD += amt;
        break;
      case 'withdrawal':
        summary.withdrawalsIQD += amt;
        break;
      default:
        break;
    }
  }

  summary.expectedBalanceIQD =
    summary.openingBalanceIQD +
    summary.cashSalesIQD +
    summary.debtCollectionsIQD +
    summary.depositsIQD -
    summary.cashPurchasesIQD -
    summary.supplierPaymentsIQD -
    summary.expensesIQD -
    summary.refundsIQD -
    summary.withdrawalsIQD;

  return summary;
}

/**
 * Aggregate financial report (daily, monthly, or custom range).
 * Distinguishes clearly between revenue, COGS, gross profit, operating expenses,
 * net profit, cash collected, and credit sales.
 */
export interface PeriodFinancialReport {
  invoiceCount: number;
  retailSalesIQD: number;
  wholesaleSalesIQD: number;
  grossSalesBeforeDiscountIQD: number;
  discountsIQD: number;
  returnsTotalIQD: number;
  netSalesIQD: number;
  cogsIQD: number;
  grossProfitIQD: number;
  expensesIQD: number;
  netProfitIQD: number;
  cashCollectedIQD: number;
  creditSalesIQD: number;
}

export function calculatePeriodFinancialReport(params: {
  sales: Sale[];
  returns: SaleReturn[];
  expenses: Expense[];
  startDate: string; // YYYY-MM-DD inclusive
  endDate: string;   // YYYY-MM-DD inclusive
}): PeriodFinancialReport {
  const { sales, returns, expenses, startDate, endDate } = params;

  const inRange = (d: string) => d >= startDate && d <= endDate;

  const filteredSales = sales.filter((s) => s.status !== 'cancelled' && inRange(s.saleDate));
  const filteredReturns = returns.filter((r) => inRange(r.returnDate));
  const filteredExpenses = expenses.filter((e) => inRange(e.expenseDate));

  let retailSalesIQD = 0;
  let wholesaleSalesIQD = 0;
  let grossSalesBeforeDiscountIQD = 0;
  let discountsIQD = 0;
  let rawNetSalesIQD = 0;
  let rawCOGS = 0;
  let cashCollectedIQD = 0;
  let creditSalesIQD = 0;

  for (const s of filteredSales) {
    if (s.saleType === 'wholesale') wholesaleSalesIQD += s.totalIQD;
    else retailSalesIQD += s.totalIQD;

    grossSalesBeforeDiscountIQD += s.subtotalIQD;
    discountsIQD += (s.itemDiscountTotalIQD || 0) + (s.invoiceDiscountIQD || 0);
    rawNetSalesIQD += s.totalIQD;
    rawCOGS += s.totalCOGS;
    cashCollectedIQD += s.paidIQD;
    creditSalesIQD += Math.max(0, s.remainingIQD);
  }

  const returnsTotalIQD = filteredReturns.reduce((sum, r) => sum + r.refundTotalIQD, 0);
  const cogsReversedIQD = filteredReturns.reduce((sum, r) => sum + r.cogsReversedIQD, 0);
  const expensesIQD = filteredExpenses.reduce((sum, e) => sum + e.amountIQD, 0);

  const netSalesIQD = rawNetSalesIQD - returnsTotalIQD;
  const cogsIQD = Math.max(0, rawCOGS - cogsReversedIQD);
  const grossProfitIQD = netSalesIQD - cogsIQD;
  const netProfitIQD = grossProfitIQD - expensesIQD;

  return {
    invoiceCount: filteredSales.length,
    retailSalesIQD,
    wholesaleSalesIQD,
    grossSalesBeforeDiscountIQD,
    discountsIQD,
    returnsTotalIQD,
    netSalesIQD,
    cogsIQD,
    grossProfitIQD,
    expensesIQD,
    netProfitIQD,
    cashCollectedIQD,
    creditSalesIQD,
  };
}

/** Date range helpers (YYYY-MM-DD in local time) */
export function toDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDateRangePreset(
  preset: 'today' | 'yesterday' | 'last7' | 'last30' | 'this_month' | 'last_month',
  now: Date = new Date(),
): { startDate: string; endDate: string } {
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  switch (preset) {
    case 'today':
      return { startDate: toDateKey(end), endDate: toDateKey(end) };
    case 'yesterday': {
      const y = new Date(end);
      y.setDate(y.getDate() - 1);
      return { startDate: toDateKey(y), endDate: toDateKey(y) };
    }
    case 'last7': {
      const s = new Date(end);
      s.setDate(s.getDate() - 6);
      return { startDate: toDateKey(s), endDate: toDateKey(end) };
    }
    case 'last30': {
      const s = new Date(end);
      s.setDate(s.getDate() - 29);
      return { startDate: toDateKey(s), endDate: toDateKey(end) };
    }
    case 'this_month': {
      const s = new Date(end.getFullYear(), end.getMonth(), 1);
      return { startDate: toDateKey(s), endDate: toDateKey(end) };
    }
    case 'last_month': {
      const s = new Date(end.getFullYear(), end.getMonth() - 1, 1);
      const e = new Date(end.getFullYear(), end.getMonth(), 0);
      return { startDate: toDateKey(s), endDate: toDateKey(e) };
    }
  }
}
