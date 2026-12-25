import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateCashDrawerSummary,
  calculateMovingWeightedAverageCost,
  calculatePeriodFinancialReport,
  calculatePurchaseLandedCosts,
  calculateSaleReturn,
  calculateSaleTotals,
  convertToIQD,
  hasDuplicateBarcode,
  resolveUnitPrice,
} from './erpCalculations';
import type { Product, Sale } from '../types/erp';

const baseProduct: Product = {
  id: 'prod-1',
  nameAr: 'شمع سيراميك للسيارات',
  nameEn: 'Ceramic Car Wax',
  sku: 'RL-CW-001',
  barcode: '6281000000011',
  category: 'العناية والتلميع',
  unit: 'عبوة',
  unitCostIQD: 0,
  retailPriceIQD: 25000,
  wholesalePriceIQD: 20000,
  tieredPrices: [
    { minQty: 5, priceIQD: 21000, label: 'جملة أول' },
    { minQty: 10, priceIQD: 19000, label: 'جملة ثانٍ' },
  ],
  minStock: 3,
  currentQty: 0,
  archived: false,
  createdByUid: 'admin-1',
};

test('Scenario 1: Barcode uniqueness detects duplicate barcodes on active products', () => {
  assert.equal(hasDuplicateBarcode([baseProduct], '6281000000011'), 'prod-1');
  assert.equal(hasDuplicateBarcode([baseProduct], '6281000000011', 'prod-1'), null);
  assert.equal(hasDuplicateBarcode([baseProduct], '999999'), null);
  assert.equal(hasDuplicateBarcode([{ ...baseProduct, archived: true }], '6281000000011'), null);
});

test('Scenario 2 & 3: Purchase 10 units @ $10 USD @ 1,500 IQD + 20,000 IQD shipping = 17,000 IQD landed unit cost', () => {
  assert.equal(convertToIQD(10, 'USD', 1500), 15000);
  const purchase = calculatePurchaseLandedCosts({
    lines: [{ productId: 'prod-1', productName: baseProduct.nameAr, qty: 10, unitPriceForeign: 10 }],
    currency: 'USD',
    exchangeRate: 1500,
    shippingIQD: 20000,
    customsIQD: 0,
    otherFeesIQD: 0,
    discountIQD: 0,
  });

  assert.equal(purchase.subtotalIQD, 150000);
  assert.equal(purchase.extraCostsIQD, 20000);
  assert.equal(purchase.totalIQD, 170000);
  assert.equal(purchase.items[0].baseUnitCostIQD, 15000);
  assert.equal(purchase.items[0].allocatedExtraCostPerUnitIQD, 2000);
  assert.equal(purchase.items[0].finalUnitCostIQD, 17000);
});

test('Scenario 4: Moving Weighted Average Cost updates correctly on subsequent purchase', () => {
  // 10 units @ 17,000 IQD + 10 units @ 19,000 IQD = 18,000 IQD average
  const avg = calculateMovingWeightedAverageCost(10, 17000, 10, 19000);
  assert.equal(avg, 18000);
});

test('Scenario 5 & 6: Tiered pricing picks retail for 1 unit, tier 1 for 5, tier 2 for 10', () => {
  assert.equal(resolveUnitPrice(baseProduct, 1, 'retail'), 25000);
  assert.equal(resolveUnitPrice(baseProduct, 1, 'wholesale'), 20000);
  assert.equal(resolveUnitPrice(baseProduct, 5, 'retail'), 21000);
  assert.equal(resolveUnitPrice(baseProduct, 10, 'retail'), 19000);
});

test('Scenario 7 & 8: POS sale computes COGS snapshot, gross profit, and flags below-cost sales', () => {
  const stocked = { ...baseProduct, unitCostIQD: 17000, currentQty: 10 };
  const retailSale = calculateSaleTotals([{ product: stocked, qty: 1, unitPriceIQD: 25000 }], 0, 'retail');
  assert.equal(retailSale.totalIQD, 25000);
  assert.equal(retailSale.totalCOGS, 17000);
  assert.equal(retailSale.grossProfitIQD, 8000);
  assert.deepEqual(retailSale.belowCostProductIds, []);

  const lossSale = calculateSaleTotals([{ product: stocked, qty: 1, unitPriceIQD: 15000 }], 0, 'retail');
  assert.deepEqual(lossSale.belowCostProductIds, ['prod-1']);
  assert.equal(lossSale.grossProfitIQD, -2000);
});

test('Scenario 9, 10 & 11: Cash drawer separates credit sales from cash, debt collection, and expenses', () => {
  const summary = calculateCashDrawerSummary([
    { id: '1', type: 'opening', amountIQD: 100000, signedAmountIQD: 100000, description: 'افتتاح', txDate: '2026-12-24', createdByUid: 'u1', createdByName: 'Admin' },
    { id: '2', type: 'cash_sale', amountIQD: 25000, signedAmountIQD: 25000, description: 'بيع نقدي', txDate: '2026-12-24', createdByUid: 'u1', createdByName: 'Admin' },
    // Partial debt payment of 15,000 from a credit sale
    { id: '3', type: 'debt_collection', amountIQD: 15000, signedAmountIQD: 15000, description: 'تسديد جزئي', txDate: '2026-12-24', createdByUid: 'u1', createdByName: 'Admin' },
    // Operating expense of 10,000
    { id: '4', type: 'expense', amountIQD: 10000, signedAmountIQD: -10000, description: 'كهرباء', txDate: '2026-12-24', createdByUid: 'u1', createdByName: 'Admin' },
  ]);

  assert.equal(summary.expectedBalanceIQD, 130000);
});

test('Scenario 12: Return of 1 good item reverses revenue, COGS, and profit accurately', () => {
  const sale: Sale = {
    id: 'sale-1',
    invoiceNumber: 'INV-1001',
    saleType: 'retail',
    customerName: 'عميل نقدي',
    paymentMethod: 'cash',
    status: 'completed',
    items: [
      {
        productId: 'prod-1',
        productName: baseProduct.nameAr,
        qty: 2,
        unitPriceIQD: 25000,
        originalUnitPriceIQD: 25000,
        costSnapshotIQD: 17000,
        discountIQD: 0,
        lineTotalIQD: 50000,
        lineCOGS: 34000,
        lineProfitIQD: 16000,
        returnedQty: 0,
      },
    ],
    subtotalIQD: 50000,
    totalIQD: 50000,
    paidIQD: 50000,
    remainingIQD: 0,
    totalCOGS: 34000,
    grossProfitIQD: 16000,
    saleDate: '2026-12-24',
    createdByUid: 'u1',
    createdByName: 'Admin',
  };

  const goodRet = calculateSaleReturn(sale, [{ productId: 'prod-1', qty: 1, condition: 'good' }]);
  assert.equal(goodRet.refundTotalIQD, 25000);
  assert.equal(goodRet.cogsReversedIQD, 17000);
  assert.equal(goodRet.profitReversedIQD, 8000);
  assert.equal(goodRet.newStatus, 'partial_return');

  const damagedRet = calculateSaleReturn(sale, [{ productId: 'prod-1', qty: 1, condition: 'damaged' }]);
  assert.equal(damagedRet.refundTotalIQD, 25000);
  assert.equal(damagedRet.cogsReversedIQD, 0);
  assert.equal(damagedRet.profitReversedIQD, 25000);
});

test('Scenario 13 & 14: Exchange rate changes do not alter historical costs & period report reconciles exactly', () => {
  // Simulate old purchase saved at 1500 rate vs new rate 1550
  const oldPurchase = calculatePurchaseLandedCosts({
    lines: [{ productId: 'prod-1', productName: 'Wax', qty: 10, unitPriceForeign: 10 }],
    currency: 'USD',
    exchangeRate: 1500,
    shippingIQD: 20000,
  });
  const futureRate = 1550;
  assert.notEqual(convertToIQD(10, 'USD', futureRate), oldPurchase.items[0].baseUnitCostIQD);
  assert.equal(oldPurchase.items[0].finalUnitCostIQD, 17000); // historical immutable

  const sale1: Sale = {
    id: 's1',
    invoiceNumber: 'INV-1',
    saleType: 'retail',
    customerName: 'أحمد',
    paymentMethod: 'cash',
    status: 'completed',
    items: [],
    subtotalIQD: 25000,
    totalIQD: 25000,
    paidIQD: 25000,
    remainingIQD: 0,
    totalCOGS: 17000,
    grossProfitIQD: 8000,
    saleDate: '2026-12-24',
    createdByUid: 'u1',
    createdByName: 'Admin',
  };
  const sale2: Sale = {
    id: 's2',
    invoiceNumber: 'INV-2',
    saleType: 'wholesale',
    customerName: 'مغسلة النور',
    paymentMethod: 'credit',
    status: 'completed',
    items: [],
    subtotalIQD: 100000,
    totalIQD: 95000,
    invoiceDiscountIQD: 5000,
    paidIQD: 40000,
    remainingIQD: 55000,
    totalCOGS: 85000,
    grossProfitIQD: 10000,
    saleDate: '2026-12-24',
    createdByUid: 'u1',
    createdByName: 'Admin',
  };

  const report = calculatePeriodFinancialReport({
    sales: [sale1, sale2],
    returns: [
      {
        id: 'r1',
        returnNumber: 'RET-1',
        saleId: 's1',
        saleInvoiceNumber: 'INV-1',
        customerName: 'أحمد',
        items: [],
        refundTotalIQD: 25000,
        cogsReversedIQD: 17000,
        profitReversedIQD: 8000,
        refundMethod: 'cash',
        reason: 'تبديل',
        returnDate: '2026-12-24',
        createdByUid: 'u1',
        createdByName: 'Admin',
      },
    ],
    expenses: [
      {
        id: 'e1',
        category: 'كهرباء',
        amountIQD: 5000,
        description: 'مولدة',
        paymentMethod: 'cash',
        expenseDate: '2026-12-24',
        createdByUid: 'u1',
        createdByName: 'Admin',
      },
    ],
    startDate: '2026-12-01',
    endDate: '2026-12-31',
  });

  assert.equal(report.invoiceCount, 2);
  assert.equal(report.netSalesIQD, 95000);
  assert.equal(report.cogsIQD, 85000);
  assert.equal(report.grossProfitIQD, 10000);
  assert.equal(report.expensesIQD, 5000);
  assert.equal(report.netProfitIQD, 5000);
  assert.equal(report.cashCollectedIQD, 65000);
  assert.equal(report.creditSalesIQD, 55000);
});
