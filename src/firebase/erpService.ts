import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  deleteDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './config';
import type {
  AuditLog,
  CashTransaction,
  Currency,
  Customer,
  CustomerPayment,
  DailyClosing,
  ExchangeRateRecord,
  Expense,
  Product,
  ProductPriceHistory,
  Purchase,
  ReturnItem,
  Sale,
  SaleItem,
  SaleReturn,
  SaleType,
  StockMovement,
  StockMovementType,
  StoreSettings,
  Supplier,
  SupplierPayment,
  UserProfile,
  UserRole,
} from '../types/erp';
import {
  calculateMovingWeightedAverageCost,
  calculatePurchaseLandedCosts,
  calculateSaleReturn,
  calculateSaleTotals,
  roundIQD,
  toDateKey,
} from '../utils/erpCalculations';
import { DEFAULT_PRODUCT_IMAGES, generateId, generateInvoiceNumber } from '../utils/formatters';

export interface ActorContext {
  uid: string;
  displayName: string;
  role: UserRole;
}

/** Safe helper to load a bounded collection */
async function listCollection<T>(
  collectionName: string,
  orderField = 'createdAt',
  maxDocs = 250,
): Promise<T[]> {
  try {
    const q = query(collection(db, collectionName), orderBy(orderField, 'desc'), limit(maxDocs));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }) as T);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, collectionName);
  }
}

export async function loadSettings(): Promise<StoreSettings | null> {
  const path = 'settings/store';
  try {
    const snap = await getDoc(doc(db, 'settings', 'store'));
    if (!snap.exists()) return null;
    return snap.data() as StoreSettings;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveSettings(settings: Omit<StoreSettings, 'updatedAt'>, actor: ActorContext): Promise<void> {
  const path = 'settings/store';
  try {
    const payload = {
      storeName: settings.storeName.trim().slice(0, 120),
      phone: (settings.phone || '').trim().slice(0, 50),
      address: (settings.address || '').trim().slice(0, 300),
      baseCurrency: 'IQD' as const,
      secondaryCurrency: 'USD' as const,
      defaultExchangeRate: Math.max(1, Number(settings.defaultExchangeRate) || 1500),
      costingMethod: 'moving_weighted_average' as const,
      defaultMinStock: Math.max(0, Number(settings.defaultMinStock) || 5),
      invoiceHeaderNote: (settings.invoiceHeaderNote || '').trim().slice(0, 300),
      invoiceFooterNote: (settings.invoiceFooterNote || '').trim().slice(0, 300),
      paperSize: settings.paperSize,
      barcodeFormat: settings.barcodeFormat,
      seeded: Boolean(settings.seeded),
      updatedAt: serverTimestamp(),
    };
    const batch = writeBatch(db);
    batch.set(doc(db, 'settings', 'store'), payload, { merge: true });
    const auditId = generateId('aud');
    batch.set(doc(db, 'auditLogs', auditId), {
      userId: actor.uid,
      userName: actor.displayName.slice(0, 120),
      userRole: actor.role,
      action: 'UPDATE_SETTINGS',
      entityType: 'settings',
      entityId: 'store',
      summary: `تحديث إعدادات المتجر (${payload.storeName})`,
      newValue: JSON.stringify({ defaultExchangeRate: payload.defaultExchangeRate, paperSize: payload.paperSize }).slice(0, 1900),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadProducts(): Promise<Product[]> {
  return listCollection<Product>('products', 'createdAt', 400);
}
export async function loadPriceHistory(): Promise<ProductPriceHistory[]> {
  return listCollection<ProductPriceHistory>('productPriceHistory', 'createdAt', 200);
}
export async function loadExchangeRates(): Promise<ExchangeRateRecord[]> {
  return listCollection<ExchangeRateRecord>('exchangeRates', 'createdAt', 120);
}
export async function loadSuppliers(): Promise<Supplier[]> {
  return listCollection<Supplier>('suppliers', 'createdAt', 200);
}
export async function loadSupplierPayments(): Promise<SupplierPayment[]> {
  return listCollection<SupplierPayment>('supplierPayments', 'createdAt', 200);
}
export async function loadPurchases(): Promise<Purchase[]> {
  return listCollection<Purchase>('purchases', 'createdAt', 200);
}
export async function loadCustomers(): Promise<Customer[]> {
  return listCollection<Customer>('customers', 'createdAt', 250);
}
export async function loadCustomerPayments(): Promise<CustomerPayment[]> {
  return listCollection<CustomerPayment>('customerPayments', 'createdAt', 250);
}
export async function loadSales(): Promise<Sale[]> {
  return listCollection<Sale>('sales', 'createdAt', 350);
}
export async function loadReturns(): Promise<SaleReturn[]> {
  return listCollection<SaleReturn>('returns', 'createdAt', 200);
}
export async function loadStockMovements(): Promise<StockMovement[]> {
  return listCollection<StockMovement>('stockMovements', 'createdAt', 350);
}
export async function loadExpenses(): Promise<Expense[]> {
  return listCollection<Expense>('expenses', 'createdAt', 250);
}
export async function loadCashTransactions(): Promise<CashTransaction[]> {
  return listCollection<CashTransaction>('cashTransactions', 'createdAt', 350);
}
export async function loadDailyClosings(): Promise<DailyClosing[]> {
  return listCollection<DailyClosing>('dailyClosings', 'createdAt', 120);
}
export async function loadAuditLogs(): Promise<AuditLog[]> {
  return listCollection<AuditLog>('auditLogs', 'createdAt', 250);
}
export async function loadUsers(): Promise<UserProfile[]> {
  return listCollection<UserProfile>('users', 'createdAt', 100);
}

function buildAuditDoc(actor: ActorContext, action: string, entityType: string, entityId: string, summary: string, oldVal?: unknown, newVal?: unknown) {
  return {
    userId: actor.uid,
    userName: actor.displayName.slice(0, 120),
    userRole: actor.role,
    action: action.slice(0, 80),
    entityType: entityType.slice(0, 80),
    entityId: entityId.slice(0, 128),
    summary: summary.slice(0, 500),
    oldValue: oldVal !== undefined ? JSON.stringify(oldVal).slice(0, 1950) : '',
    newValue: newVal !== undefined ? JSON.stringify(newVal).slice(0, 1950) : '',
    createdAt: serverTimestamp(),
  };
}

/** Create or update a product with price history, initial stock movement, and audit trail */
export async function saveProduct(
  input: Omit<Product, 'id' | 'createdByUid' | 'createdAt' | 'updatedAt'>,
  existing: Product | null,
  actor: ActorContext,
): Promise<string> {
  const productId = existing ? existing.id : generateId('prod');
  const path = `products/${productId}`;
  try {
    const batch = writeBatch(db);
    const cleanQty = Math.max(0, Number(input.currentQty) || 0);
    const docData: Record<string, unknown> = {
      nameAr: input.nameAr.trim().slice(0, 200),
      nameEn: (input.nameEn || '').trim().slice(0, 200),
      sku: input.sku.trim().slice(0, 80),
      barcode: (input.barcode || '').trim().slice(0, 80),
      category: input.category.trim().slice(0, 100),
      subCategory: (input.subCategory || '').trim().slice(0, 100),
      brand: (input.brand || '').trim().slice(0, 100),
      manufacturer: (input.manufacturer || '').trim().slice(0, 120),
      description: (input.description || '').trim().slice(0, 1000),
      unit: input.unit.trim().slice(0, 40),
      pcsPerCarton: Math.max(1, Number(input.pcsPerCarton) || 1),
      purchasePrice: Math.max(0, Number(input.purchasePrice) || 0),
      purchaseCurrency: input.purchaseCurrency === 'USD' ? 'USD' : 'IQD',
      exchangeRateUsed: Math.max(1, Number(input.exchangeRateUsed) || 1500),
      unitCostIQD: roundIQD(Math.max(0, Number(input.unitCostIQD) || 0)),
      retailPriceIQD: roundIQD(Math.max(0, Number(input.retailPriceIQD) || 0)),
      wholesalePriceIQD: roundIQD(Math.max(0, Number(input.wholesalePriceIQD) || 0)),
      tieredPrices: (input.tieredPrices || []).slice(0, 10).map((t) => ({
        minQty: Math.max(1, Number(t.minQty) || 1),
        priceIQD: roundIQD(Math.max(0, Number(t.priceIQD) || 0)),
        label: (t.label || '').trim().slice(0, 40),
      })),
      minStock: Math.max(0, Number(input.minStock) || 0),
      currentQty: existing ? existing.currentQty : cleanQty, // Never directly overwrite stock qty on edit
      reservedQty: existing ? existing.reservedQty || 0 : 0,
      totalPurchased: existing ? existing.totalPurchased || 0 : cleanQty,
      totalSold: existing ? existing.totalSold || 0 : 0,
      totalReturned: existing ? existing.totalReturned || 0 : 0,
      supplierId: (input.supplierId || '').trim().slice(0, 128),
      supplierName: (input.supplierName || '').trim().slice(0, 160),
      storageLocation: (input.storageLocation || '').trim().slice(0, 120),
      notes: (input.notes || '').trim().slice(0, 1000),
      imageUrl: (input.imageUrl || '').trim().slice(0, 1000),
      archived: Boolean(input.archived),
      createdByUid: existing ? existing.createdByUid : actor.uid,
      createdAt: existing ? existing.createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    batch.set(doc(db, 'products', productId), docData);

    // Track price change if editing
    if (
      existing &&
      (existing.unitCostIQD !== docData.unitCostIQD ||
        existing.retailPriceIQD !== docData.retailPriceIQD ||
        existing.wholesalePriceIQD !== docData.wholesalePriceIQD)
    ) {
      batch.set(doc(db, 'productPriceHistory', generateId('ph')), {
        productId,
        productName: docData.nameAr,
        oldCostIQD: existing.unitCostIQD,
        newCostIQD: docData.unitCostIQD,
        oldRetailIQD: existing.retailPriceIQD,
        newRetailIQD: docData.retailPriceIQD,
        oldWholesaleIQD: existing.wholesalePriceIQD,
        newWholesaleIQD: docData.wholesalePriceIQD,
        reason: 'تعديل يدوي لبيانات المنتج',
        changedByUid: actor.uid,
        changedByName: actor.displayName.slice(0, 120),
        createdAt: serverTimestamp(),
      });
    }

    // Create initial opening stock movement if new product has qty > 0
    if (!existing && cleanQty > 0) {
      batch.set(doc(db, 'stockMovements', generateId('mov')), {
        productId,
        productName: docData.nameAr,
        type: 'manual_in' as StockMovementType,
        qtyChange: cleanQty,
        previousQty: 0,
        newQty: cleanQty,
        unitCostIQD: docData.unitCostIQD,
        toLocation: docData.storageLocation || 'المستودع الرئيسي',
        referenceType: 'opening',
        referenceId: productId,
        reason: 'رصيد افتتاحي عند إضافة المنتج',
        createdByUid: actor.uid,
        createdByName: actor.displayName.slice(0, 120),
        createdAt: serverTimestamp(),
      });
    }

    batch.set(
      doc(db, 'auditLogs', generateId('aud')),
      buildAuditDoc(
        actor,
        existing ? 'UPDATE_PRODUCT' : 'CREATE_PRODUCT',
        'product',
        productId,
        existing ? `تعديل المنتج: ${docData.nameAr}` : `إضافة منتج جديد: ${docData.nameAr}`,
        existing ? { retailPriceIQD: existing.retailPriceIQD, wholesalePriceIQD: existing.wholesalePriceIQD, unitCostIQD: existing.unitCostIQD } : undefined,
        { retailPriceIQD: docData.retailPriceIQD, wholesalePriceIQD: docData.wholesalePriceIQD, unitCostIQD: docData.unitCostIQD },
      ),
    );

    await batch.commit();
    return productId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/** Bulk update product retail/wholesale prices atomically with audit trail */
export async function bulkUpdatePrices(
  products: Product[],
  targetField: 'retailPriceIQD' | 'wholesalePriceIQD',
  percentChange: number,
  reason: string,
  actor: ActorContext,
): Promise<void> {
  try {
    const batch = writeBatch(db);
    for (const p of products.slice(0, 40)) {
      const oldVal = p[targetField];
      const newVal = Math.max(0, roundIQD(oldVal * (1 + percentChange / 100)));
      if (newVal === oldVal) continue;
      batch.update(doc(db, 'products', p.id), {
        [targetField]: newVal,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'productPriceHistory', generateId('ph')), {
        productId: p.id,
        productName: p.nameAr,
        oldCostIQD: p.unitCostIQD,
        newCostIQD: p.unitCostIQD,
        oldRetailIQD: p.retailPriceIQD,
        newRetailIQD: targetField === 'retailPriceIQD' ? newVal : p.retailPriceIQD,
        oldWholesaleIQD: p.wholesalePriceIQD,
        newWholesaleIQD: targetField === 'wholesalePriceIQD' ? newVal : p.wholesalePriceIQD,
        reason: reason.trim().slice(0, 300) || `تعديل جماعي ${percentChange}%`,
        changedByUid: actor.uid,
        changedByName: actor.displayName.slice(0, 120),
        createdAt: serverTimestamp(),
      });
    }
    batch.set(
      doc(db, 'auditLogs', generateId('aud')),
      buildAuditDoc(
        actor,
        'BULK_PRICE_UPDATE',
        'product',
        'bulk',
        `تعديل جماعي لأسعار ${products.length} منتج بنسبة ${percentChange}%`,
      ),
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'products');
  }
}

/** Update USD/IQD exchange rate and record immutable historical log */
export async function updateExchangeRate(
  newRate: number,
  notes: string,
  actor: ActorContext,
): Promise<void> {
  const safeRate = roundIQD(Math.max(1, Number(newRate) || 1500));
  const rateId = generateId('fx');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'exchangeRates', rateId), {
      rate: safeRate,
      notes: notes.trim().slice(0, 400),
      setByUid: actor.uid,
      setByName: actor.displayName.slice(0, 120),
      createdAt: serverTimestamp(),
    });
    batch.set(
      doc(db, 'settings', 'store'),
      {
        defaultExchangeRate: safeRate,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
    batch.set(
      doc(db, 'auditLogs', generateId('aud')),
      buildAuditDoc(
        actor,
        'UPDATE_EXCHANGE_RATE',
        'exchangeRates',
        rateId,
        `تحديث سعر صرف الدولار إلى ${safeRate.toLocaleString('en-US')} د.ع`,
        undefined,
        { rate: safeRate, notes },
      ),
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'exchangeRates');
  }
}

/** Create or update supplier */
export async function saveSupplier(
  input: { name: string; phone?: string; address?: string; notes?: string },
  existing: Supplier | null,
  actor: ActorContext,
): Promise<string> {
  const id = existing ? existing.id : generateId('sup');
  try {
    await setDoc(doc(db, 'suppliers', id), {
      name: input.name.trim().slice(0, 160),
      phone: (input.phone || '').trim().slice(0, 50),
      address: (input.address || '').trim().slice(0, 300),
      totalPurchasesIQD: existing ? existing.totalPurchasesIQD : 0,
      totalPaidIQD: existing ? existing.totalPaidIQD : 0,
      balanceIQD: existing ? existing.balanceIQD : 0,
      notes: (input.notes || '').trim().slice(0, 800),
      createdByUid: existing ? existing.createdByUid : actor.uid,
      createdAt: existing ? existing.createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `suppliers/${id}`);
  }
}

/** Atomic purchase confirmation transaction */
export async function confirmPurchaseTransaction(params: {
  supplierId: string;
  currency: Currency;
  exchangeRate: number;
  lines: { productId: string; productName: string; barcode?: string; qty: number; unitPriceForeign: number }[];
  discountIQD: number;
  shippingIQD: number;
  customsIQD: number;
  otherFeesIQD: number;
  paidIQD: number;
  paymentMethod: 'cash' | 'transfer' | 'credit';
  notes: string;
  actor: ActorContext;
}): Promise<string> {
  const purchaseId = generateId('pur');
  const invoiceNumber = generateInvoiceNumber('PO');
  const txDate = toDateKey();

  const costResult = calculatePurchaseLandedCosts({
    lines: params.lines,
    currency: params.currency,
    exchangeRate: params.exchangeRate,
    discountIQD: params.discountIQD,
    shippingIQD: params.shippingIQD,
    customsIQD: params.customsIQD,
    otherFeesIQD: params.otherFeesIQD,
  });

  const paidIQD = Math.min(costResult.totalIQD, Math.max(0, roundIQD(params.paidIQD)));
  const remainingIQD = Math.max(0, costResult.totalIQD - paidIQD);

  try {
    await runTransaction(db, async (tx) => {
      const supRef = doc(db, 'suppliers', params.supplierId);
      const supSnap = await tx.get(supRef);
      if (!supSnap.exists()) throw new Error('المورد المحدد غير موجود.');
      const supData = supSnap.data() as Supplier;

      // Read all product snapshots first (Firestore transaction invariant)
      const prodSnaps = [];
      for (const item of costResult.items) {
        const pRef = doc(db, 'products', item.productId);
        const pSnap = await tx.get(pRef);
        if (!pSnap.exists()) throw new Error(`المنتج غير موجود: ${item.productName}`);
        prodSnaps.push({ item, pRef, pData: pSnap.data() as Product });
      }

      // Write purchase invoice
      tx.set(doc(db, 'purchases', purchaseId), {
        invoiceNumber,
        supplierId: params.supplierId,
        supplierName: supData.name,
        currency: params.currency,
        exchangeRateUsed: Math.max(1, Number(params.exchangeRate) || 1500),
        subtotalForeign: costResult.subtotalForeign,
        subtotalIQD: costResult.subtotalIQD,
        discountIQD: costResult.discountIQD,
        shippingIQD: Math.max(0, roundIQD(params.shippingIQD)),
        customsIQD: Math.max(0, roundIQD(params.customsIQD)),
        otherFeesIQD: Math.max(0, roundIQD(params.otherFeesIQD)),
        totalIQD: costResult.totalIQD,
        paidIQD,
        remainingIQD,
        paymentMethod: params.paymentMethod,
        items: costResult.items,
        notes: params.notes.trim().slice(0, 1000),
        createdByUid: params.actor.uid,
        createdByName: params.actor.displayName.slice(0, 120),
        createdAt: serverTimestamp(),
      });

      // Update each product quantity, MWAC cost, and create stock movement
      for (const { item, pRef, pData } of prodSnaps) {
        const prevQty = Math.max(0, Number(pData.currentQty) || 0);
        const newQty = prevQty + item.qty;
        const newAvgCost = calculateMovingWeightedAverageCost(
          prevQty,
          pData.unitCostIQD,
          item.qty,
          item.finalUnitCostIQD,
        );

        tx.update(pRef, {
          currentQty: newQty,
          totalPurchased: (Number(pData.totalPurchased) || 0) + item.qty,
          unitCostIQD: newAvgCost,
          purchasePrice: item.unitPriceForeign,
          purchaseCurrency: params.currency,
          exchangeRateUsed: Math.max(1, Number(params.exchangeRate) || 1500),
          updatedAt: serverTimestamp(),
        });

        tx.set(doc(db, 'stockMovements', generateId('mov')), {
          productId: item.productId,
          productName: item.productName,
          type: 'purchase_in' as StockMovementType,
          qtyChange: item.qty,
          previousQty: prevQty,
          newQty,
          unitCostIQD: item.finalUnitCostIQD,
          toLocation: pData.storageLocation || 'المستودع الرئيسي',
          referenceType: 'purchase',
          referenceId: purchaseId,
          reason: `فاتورة شراء رقم ${invoiceNumber}`,
          createdByUid: params.actor.uid,
          createdByName: params.actor.displayName.slice(0, 120),
          createdAt: serverTimestamp(),
        });
      }

      // Update supplier balance
      tx.update(supRef, {
        totalPurchasesIQD: (Number(supData.totalPurchasesIQD) || 0) + costResult.totalIQD,
        totalPaidIQD: (Number(supData.totalPaidIQD) || 0) + paidIQD,
        balanceIQD: (Number(supData.balanceIQD) || 0) + remainingIQD,
        updatedAt: serverTimestamp(),
      });

      // Cash drawer outflow if paid in cash
      if (params.paymentMethod === 'cash' && paidIQD > 0) {
        tx.set(doc(db, 'cashTransactions', generateId('tx')), {
          type: 'cash_purchase',
          amountIQD: paidIQD,
          signedAmountIQD: -paidIQD,
          referenceId: purchaseId,
          description: `دفعة شراء نقدية - ${invoiceNumber} (${supData.name})`,
          txDate,
          createdByUid: params.actor.uid,
          createdByName: params.actor.displayName.slice(0, 120),
          createdAt: serverTimestamp(),
        });
      }

      // Audit log
      tx.set(
        doc(db, 'auditLogs', generateId('aud')),
        buildAuditDoc(
          params.actor,
          'CREATE_PURCHASE',
          'purchase',
          purchaseId,
          `اعتماد فاتورة شراء ${invoiceNumber} بمبلغ ${costResult.totalIQD.toLocaleString('en-US')} د.ع`,
          undefined,
          { invoiceNumber, totalIQD: costResult.totalIQD, rate: params.exchangeRate },
        ),
      );
    });
    return purchaseId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `purchases/${purchaseId}`);
  }
}

/** Record supplier debt payment */
export async function recordSupplierPayment(params: {
  supplierId: string;
  amountIQD: number;
  paymentMethod: 'cash' | 'transfer' | 'card';
  notes: string;
  actor: ActorContext;
}): Promise<void> {
  const safeAmount = roundIQD(Math.max(1, params.amountIQD));
  const paymentId = generateId('spay');
  const txDate = toDateKey();
  try {
    await runTransaction(db, async (tx) => {
      const supRef = doc(db, 'suppliers', params.supplierId);
      const supSnap = await tx.get(supRef);
      if (!supSnap.exists()) throw new Error('المورد غير موجود.');
      const supData = supSnap.data() as Supplier;

      tx.set(doc(db, 'supplierPayments', paymentId), {
        supplierId: params.supplierId,
        supplierName: supData.name,
        amountIQD: safeAmount,
        paymentMethod: params.paymentMethod,
        notes: params.notes.trim().slice(0, 400),
        createdByUid: params.actor.uid,
        createdByName: params.actor.displayName.slice(0, 120),
        createdAt: serverTimestamp(),
      });

      tx.update(supRef, {
        totalPaidIQD: (Number(supData.totalPaidIQD) || 0) + safeAmount,
        balanceIQD: Math.max(0, (Number(supData.balanceIQD) || 0) - safeAmount),
        updatedAt: serverTimestamp(),
      });

      if (params.paymentMethod === 'cash') {
        tx.set(doc(db, 'cashTransactions', generateId('tx')), {
          type: 'supplier_payment',
          amountIQD: safeAmount,
          signedAmountIQD: -safeAmount,
          referenceId: paymentId,
          description: `تسديد دفعة للمورد: ${supData.name}`,
          txDate,
          createdByUid: params.actor.uid,
          createdByName: params.actor.displayName.slice(0, 120),
          createdAt: serverTimestamp(),
        });
      }

      tx.set(
        doc(db, 'auditLogs', generateId('aud')),
        buildAuditDoc(params.actor, 'SUPPLIER_PAYMENT', 'supplier', params.supplierId, `تسديد ${safeAmount.toLocaleString('en-US')} د.ع للمورد ${supData.name}`),
      );
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'supplierPayments');
  }
}

/** Create or update customer */
export async function saveCustomer(
  input: { name: string; phone?: string; address?: string; customerType: SaleType; notes?: string },
  existing: Customer | null,
  actor: ActorContext,
): Promise<string> {
  const id = existing ? existing.id : generateId('cust');
  try {
    await setDoc(doc(db, 'customers', id), {
      name: input.name.trim().slice(0, 160),
      phone: (input.phone || '').trim().slice(0, 50),
      address: (input.address || '').trim().slice(0, 300),
      customerType: input.customerType,
      totalPurchasesIQD: existing ? existing.totalPurchasesIQD : 0,
      totalPaidIQD: existing ? existing.totalPaidIQD : 0,
      balanceIQD: existing ? existing.balanceIQD : 0,
      notes: (input.notes || '').trim().slice(0, 800),
      createdByUid: existing ? existing.createdByUid : actor.uid,
      createdAt: existing ? existing.createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `customers/${id}`);
  }
}

/** Atomic POS Sale confirmation transaction */
export async function confirmSaleTransaction(params: {
  saleType: SaleType;
  customerId?: string;
  customerName: string;
  paymentMethod: Sale['paymentMethod'];
  paidIQD: number;
  draftLines: { product: Product; qty: number; unitPriceIQD: number; discountIQD?: number }[];
  invoiceDiscountIQD: number;
  belowCostApprovedBy?: string;
  notes?: string;
  actor: ActorContext;
}): Promise<{ saleId: string; invoiceNumber: string; sale: Sale }> {
  const saleId = generateId('sale');
  const invoiceNumber = generateInvoiceNumber('RL');
  const saleDate = toDateKey();

  const calc = calculateSaleTotals(params.draftLines, params.invoiceDiscountIQD, params.saleType);
  if (calc.belowCostProductIds.length > 0 && !params.belowCostApprovedBy) {
    throw new Error('يوجد منتج بسعر أقل من التكلفة ويحتاج موافقة المدير.');
  }

  const paidIQD =
    params.paymentMethod === 'credit'
      ? Math.min(calc.totalIQD, Math.max(0, roundIQD(params.paidIQD)))
      : calc.totalIQD;
  const remainingIQD = Math.max(0, calc.totalIQD - paidIQD);

  try {
    let createdSale!: Sale;
    await runTransaction(db, async (tx) => {
      // Read customer if specified
      let custRef = null;
      let custData: Customer | null = null;
      if (params.customerId) {
        custRef = doc(db, 'customers', params.customerId);
        const cSnap = await tx.get(custRef);
        if (cSnap.exists()) custData = cSnap.data() as Customer;
      }

      // Read all products and verify stock sufficiency
      const prodSnaps = [];
      for (const item of calc.items) {
        const pRef = doc(db, 'products', item.productId);
        const pSnap = await tx.get(pRef);
        if (!pSnap.exists()) throw new Error(`المنتج غير موجود: ${item.productName}`);
        const pData = pSnap.data() as Product;
        if ((Number(pData.currentQty) || 0) < item.qty) {
          throw new Error(`الكمية المتوفرة غير كافية للمنتج: ${pData.nameAr} (المتوفر: ${pData.currentQty})`);
        }
        prodSnaps.push({ item, pRef, pData });
      }

      const salePayload = {
        invoiceNumber,
        saleType: params.saleType,
        customerId: params.customerId || '',
        customerName: (custData?.name || params.customerName || 'زبون نقدي').trim().slice(0, 160),
        paymentMethod: params.paymentMethod,
        status: 'completed' as const,
        items: calc.items as SaleItem[],
        subtotalIQD: calc.subtotalIQD,
        itemDiscountTotalIQD: calc.itemDiscountTotalIQD,
        invoiceDiscountIQD: calc.invoiceDiscountIQD,
        totalIQD: calc.totalIQD,
        paidIQD,
        remainingIQD,
        totalCOGS: calc.totalCOGS,
        grossProfitIQD: calc.grossProfitIQD,
        returnedAmountIQD: 0,
        belowCostApprovedBy: (params.belowCostApprovedBy || '').slice(0, 120),
        notes: (params.notes || '').trim().slice(0, 1000),
        saleDate,
        createdByUid: params.actor.uid,
        createdByName: params.actor.displayName.slice(0, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      tx.set(doc(db, 'sales', saleId), salePayload);
      createdSale = { id: saleId, ...salePayload, createdAt: new Date(), updatedAt: new Date() };

      // Deduct stock and record immutable stock movements
      for (const { item, pRef, pData } of prodSnaps) {
        const prevQty = Math.max(0, Number(pData.currentQty) || 0);
        const newQty = Math.max(0, prevQty - item.qty);
        tx.update(pRef, {
          currentQty: newQty,
          totalSold: (Number(pData.totalSold) || 0) + item.qty,
          updatedAt: serverTimestamp(),
        });

        tx.set(doc(db, 'stockMovements', generateId('mov')), {
          productId: item.productId,
          productName: item.productName,
          type: 'sale_out' as StockMovementType,
          qtyChange: -item.qty,
          previousQty: prevQty,
          newQty,
          unitCostIQD: item.costSnapshotIQD,
          fromLocation: pData.storageLocation || 'المتجر',
          referenceType: 'sale',
          referenceId: saleId,
          reason: `بيع فاتورة رقم ${invoiceNumber}`,
          createdByUid: params.actor.uid,
          createdByName: params.actor.displayName.slice(0, 120),
          createdAt: serverTimestamp(),
        });
      }

      // Update customer ledger
      if (custRef && custData) {
        tx.update(custRef, {
          totalPurchasesIQD: (Number(custData.totalPurchasesIQD) || 0) + calc.totalIQD,
          totalPaidIQD: (Number(custData.totalPaidIQD) || 0) + paidIQD,
          balanceIQD: (Number(custData.balanceIQD) || 0) + remainingIQD,
          updatedAt: serverTimestamp(),
        });
      }

      // Cash drawer inflow ONLY for cash portion actually received
      if (params.paymentMethod === 'cash' && paidIQD > 0) {
        tx.set(doc(db, 'cashTransactions', generateId('tx')), {
          type: 'cash_sale',
          amountIQD: paidIQD,
          signedAmountIQD: paidIQD,
          referenceId: saleId,
          description: `مبيعات نقدية - ${invoiceNumber} (${salePayload.customerName})`,
          txDate: saleDate,
          createdByUid: params.actor.uid,
          createdByName: params.actor.displayName.slice(0, 120),
          createdAt: serverTimestamp(),
        });
      } else if (params.paymentMethod === 'credit' && paidIQD > 0) {
        tx.set(doc(db, 'cashTransactions', generateId('tx')), {
          type: 'cash_sale',
          amountIQD: paidIQD,
          signedAmountIQD: paidIQD,
          referenceId: saleId,
          description: `دفعة مقدمة على بيع آجل - ${invoiceNumber}`,
          txDate: saleDate,
          createdByUid: params.actor.uid,
          createdByName: params.actor.displayName.slice(0, 120),
          createdAt: serverTimestamp(),
        });
      }

      tx.set(
        doc(db, 'auditLogs', generateId('aud')),
        buildAuditDoc(
          params.actor,
          'CREATE_SALE',
          'sale',
          saleId,
          `إتمام بيع ${invoiceNumber} بقيمة ${calc.totalIQD.toLocaleString('en-US')} د.ع (${params.saleType === 'wholesale' ? 'جملة' : 'مفرد'})`,
          undefined,
          { invoiceNumber, totalIQD: calc.totalIQD, paymentMethod: params.paymentMethod },
        ),
      );
    });

    return { saleId, invoiceNumber, sale: createdSale };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `sales/${saleId}`);
  }
}

/** Record partial or full customer debt payment */
export async function recordCustomerPayment(params: {
  customerId: string;
  amountIQD: number;
  paymentMethod: 'cash' | 'transfer' | 'card';
  notes: string;
  actor: ActorContext;
}): Promise<void> {
  const safeAmount = roundIQD(Math.max(1, params.amountIQD));
  const paymentId = generateId('cpay');
  const txDate = toDateKey();
  try {
    await runTransaction(db, async (tx) => {
      const custRef = doc(db, 'customers', params.customerId);
      const custSnap = await tx.get(custRef);
      if (!custSnap.exists()) throw new Error('الزبون غير موجود.');
      const custData = custSnap.data() as Customer;

      tx.set(doc(db, 'customerPayments', paymentId), {
        customerId: params.customerId,
        customerName: custData.name,
        amountIQD: safeAmount,
        paymentMethod: params.paymentMethod,
        notes: params.notes.trim().slice(0, 400),
        createdByUid: params.actor.uid,
        createdByName: params.actor.displayName.slice(0, 120),
        createdAt: serverTimestamp(),
      });

      tx.update(custRef, {
        totalPaidIQD: (Number(custData.totalPaidIQD) || 0) + safeAmount,
        balanceIQD: Math.max(0, (Number(custData.balanceIQD) || 0) - safeAmount),
        updatedAt: serverTimestamp(),
      });

      // Debt collection adds to cash drawer WITHOUT double-counting profit!
      if (params.paymentMethod === 'cash') {
        tx.set(doc(db, 'cashTransactions', generateId('tx')), {
          type: 'debt_collection',
          amountIQD: safeAmount,
          signedAmountIQD: safeAmount,
          referenceId: paymentId,
          description: `تحصيل دين من الزبون: ${custData.name}`,
          txDate,
          createdByUid: params.actor.uid,
          createdByName: params.actor.displayName.slice(0, 120),
          createdAt: serverTimestamp(),
        });
      }

      tx.set(
        doc(db, 'auditLogs', generateId('aud')),
        buildAuditDoc(params.actor, 'CUSTOMER_PAYMENT', 'customer', params.customerId, `استلام دفعة ${safeAmount.toLocaleString('en-US')} د.ع من ${custData.name}`),
      );
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'customerPayments');
  }
}

/** Process atomic sale return */
export async function confirmSaleReturnTransaction(params: {
  sale: Sale;
  returnLines: { productId: string; qty: number; condition: 'good' | 'damaged' }[];
  refundMethod: 'cash' | 'credit_balance' | 'transfer';
  reason: string;
  actor: ActorContext;
}): Promise<string> {
  const returnId = generateId('ret');
  const returnNumber = generateInvoiceNumber('RET');
  const returnDate = toDateKey();

  const calc = calculateSaleReturn(params.sale, params.returnLines);
  if (calc.items.length === 0) throw new Error('يرجى تحديد كمية صالحة للإرجاع.');

  try {
    await runTransaction(db, async (tx) => {
      const saleRef = doc(db, 'sales', params.sale.id);
      const saleSnap = await tx.get(saleRef);
      if (!saleSnap.exists()) throw new Error('فاتورة البيع غير موجودة.');
      const saleData = saleSnap.data() as Sale;

      let custRef = null;
      let custData: Customer | null = null;
      if (saleData.customerId) {
        custRef = doc(db, 'customers', saleData.customerId);
        const cSnap = await tx.get(custRef);
        if (cSnap.exists()) custData = cSnap.data() as Customer;
      }

      const prodSnaps = [];
      for (const item of calc.items) {
        const pRef = doc(db, 'products', item.productId);
        const pSnap = await tx.get(pRef);
        if (pSnap.exists()) {
          prodSnaps.push({ item, pRef, pData: pSnap.data() as Product });
        }
      }

      tx.set(doc(db, 'returns', returnId), {
        returnNumber,
        saleId: params.sale.id,
        saleInvoiceNumber: saleData.invoiceNumber,
        customerId: saleData.customerId || '',
        customerName: saleData.customerName,
        items: calc.items as ReturnItem[],
        refundTotalIQD: calc.refundTotalIQD,
        cogsReversedIQD: calc.cogsReversedIQD,
        profitReversedIQD: calc.profitReversedIQD,
        refundMethod: params.refundMethod,
        reason: params.reason.trim().slice(0, 500),
        returnDate,
        createdByUid: params.actor.uid,
        createdByName: params.actor.displayName.slice(0, 120),
        createdAt: serverTimestamp(),
      });

      // Update sale status & returnedAmountIQD
      tx.update(saleRef, {
        status: calc.newStatus,
        returnedAmountIQD: (Number(saleData.returnedAmountIQD) || 0) + calc.refundTotalIQD,
        updatedAt: serverTimestamp(),
      });

      // Update stock & create movement records
      for (const { item, pRef, pData } of prodSnaps) {
        const prevQty = Math.max(0, Number(pData.currentQty) || 0);
        const newQty = item.condition === 'good' ? prevQty + item.qty : prevQty;

        tx.update(pRef, {
          currentQty: newQty,
          totalReturned: (Number(pData.totalReturned) || 0) + item.qty,
          updatedAt: serverTimestamp(),
        });

        tx.set(doc(db, 'stockMovements', generateId('mov')), {
          productId: item.productId,
          productName: item.productName,
          type: (item.condition === 'good' ? 'return_restock' : 'return_damaged') as StockMovementType,
          qtyChange: item.condition === 'good' ? item.qty : 0,
          previousQty: prevQty,
          newQty,
          unitCostIQD: item.costSnapshotIQD,
          toLocation: item.condition === 'good' ? pData.storageLocation || 'المتجر' : 'منطقة التالف',
          referenceType: 'return',
          referenceId: returnId,
          reason: `مرتجع (${item.condition === 'good' ? 'صالح' : 'تالف'}) - ${returnNumber}: ${params.reason}`,
          createdByUid: params.actor.uid,
          createdByName: params.actor.displayName.slice(0, 120),
          createdAt: serverTimestamp(),
        });
      }

      if (custRef && custData && params.refundMethod === 'credit_balance') {
        tx.update(custRef, {
          balanceIQD: Math.max(0, (Number(custData.balanceIQD) || 0) - calc.refundTotalIQD),
          updatedAt: serverTimestamp(),
        });
      }

      if (params.refundMethod === 'cash' && calc.refundTotalIQD > 0) {
        tx.set(doc(db, 'cashTransactions', generateId('tx')), {
          type: 'refund',
          amountIQD: calc.refundTotalIQD,
          signedAmountIQD: -calc.refundTotalIQD,
          referenceId: returnId,
          description: `استرجاع نقدي للفاتورة ${saleData.invoiceNumber} (${returnNumber})`,
          txDate: returnDate,
          createdByUid: params.actor.uid,
          createdByName: params.actor.displayName.slice(0, 120),
          createdAt: serverTimestamp(),
        });
      }

      tx.set(
        doc(db, 'auditLogs', generateId('aud')),
        buildAuditDoc(params.actor, 'SALE_RETURN', 'return', returnId, `إرجاع من الفاتورة ${saleData.invoiceNumber} بقيمة ${calc.refundTotalIQD.toLocaleString('en-US')} د.ع`),
      );
    });
    return returnId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `returns/${returnId}`);
  }
}

/** Controlled stock movement (never edit quantity directly without a ledger record!) */
export async function recordManualStockMovement(params: {
  productId: string;
  type: StockMovementType;
  qtyChange: number; // signed delta OR for transfer = 0
  fromLocation?: string;
  toLocation?: string;
  reason: string;
  actor: ActorContext;
}): Promise<void> {
  const movId = generateId('mov');
  try {
    await runTransaction(db, async (tx) => {
      const pRef = doc(db, 'products', params.productId);
      const pSnap = await tx.get(pRef);
      if (!pSnap.exists()) throw new Error('المنتج غير موجود.');
      const pData = pSnap.data() as Product;
      const prevQty = Math.max(0, Number(pData.currentQty) || 0);
      const delta = params.type === 'transfer' ? 0 : Number(params.qtyChange) || 0;
      const newQty = Math.max(0, prevQty + delta);

      const updates: Record<string, unknown> = {
        currentQty: newQty,
        updatedAt: serverTimestamp(),
      };
      if (params.type === 'transfer' && params.toLocation) {
        updates.storageLocation = params.toLocation.trim().slice(0, 120);
      }
      if (params.type === 'manual_in' && delta > 0) {
        updates.totalPurchased = (Number(pData.totalPurchased) || 0) + delta;
      }

      tx.update(pRef, updates);

      tx.set(doc(db, 'stockMovements', movId), {
        productId: params.productId,
        productName: pData.nameAr,
        type: params.type,
        qtyChange: delta,
        previousQty: prevQty,
        newQty,
        unitCostIQD: pData.unitCostIQD,
        fromLocation: (params.fromLocation || pData.storageLocation || '').slice(0, 120),
        toLocation: (params.toLocation || pData.storageLocation || '').slice(0, 120),
        referenceType: 'manual',
        referenceId: movId,
        reason: params.reason.trim().slice(0, 500),
        createdByUid: params.actor.uid,
        createdByName: params.actor.displayName.slice(0, 120),
        createdAt: serverTimestamp(),
      });

      tx.set(
        doc(db, 'auditLogs', generateId('aud')),
        buildAuditDoc(params.actor, 'STOCK_MOVEMENT', 'product', params.productId, `حركة مخزون (${params.type}) للمنتج ${pData.nameAr}: ${prevQty} → ${newQty}`),
      );
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'stockMovements');
  }
}

/** Add operating expense + cash transaction if paid in cash */
export async function recordExpense(params: {
  category: string;
  amountIQD: number;
  description: string;
  paymentMethod: 'cash' | 'card' | 'transfer';
  expenseDate: string;
  actor: ActorContext;
}): Promise<void> {
  const id = generateId('exp');
  const safeAmount = roundIQD(Math.max(1, params.amountIQD));
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'expenses', id), {
      category: params.category.trim().slice(0, 80),
      amountIQD: safeAmount,
      description: params.description.trim().slice(0, 500),
      paymentMethod: params.paymentMethod,
      expenseDate: params.expenseDate,
      createdByUid: params.actor.uid,
      createdByName: params.actor.displayName.slice(0, 120),
      createdAt: serverTimestamp(),
    });
    if (params.paymentMethod === 'cash') {
      batch.set(doc(db, 'cashTransactions', generateId('tx')), {
        type: 'expense',
        amountIQD: safeAmount,
        signedAmountIQD: -safeAmount,
        referenceId: id,
        description: `مصروف (${params.category}): ${params.description}`,
        txDate: params.expenseDate,
        createdByUid: params.actor.uid,
        createdByName: params.actor.displayName.slice(0, 120),
        createdAt: serverTimestamp(),
      });
    }
    batch.set(
      doc(db, 'auditLogs', generateId('aud')),
      buildAuditDoc(params.actor, 'CREATE_EXPENSE', 'expense', id, `تسجيل مصروف ${params.category}: ${safeAmount.toLocaleString('en-US')} د.ع`),
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `expenses/${id}`);
  }
}

/** Add cash drawer opening balance, deposit, or withdrawal */
export async function recordCashAdjustment(params: {
  type: 'opening' | 'deposit' | 'withdrawal';
  amountIQD: number;
  description: string;
  txDate: string;
  actor: ActorContext;
}): Promise<void> {
  const id = generateId('tx');
  const safeAmount = roundIQD(Math.max(1, params.amountIQD));
  const signedAmountIQD = params.type === 'withdrawal' ? -safeAmount : safeAmount;
  try {
    await setDoc(doc(db, 'cashTransactions', id), {
      type: params.type,
      amountIQD: safeAmount,
      signedAmountIQD,
      description: params.description.trim().slice(0, 400),
      txDate: params.txDate,
      createdByUid: params.actor.uid,
      createdByName: params.actor.displayName.slice(0, 120),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `cashTransactions/${id}`);
  }
}

/** Close the day with cash drawer reconciliation */
export async function closeDayCashDrawer(params: {
  closingDate: string;
  openingBalanceIQD: number;
  cashSalesIQD: number;
  debtCollectionsIQD: number;
  cashPurchasesIQD: number;
  expensesIQD: number;
  refundsIQD: number;
  withdrawalsIQD: number;
  expectedBalanceIQD: number;
  actualCountedIQD: number;
  notes: string;
  actor: ActorContext;
}): Promise<void> {
  const id = generateId('cls');
  const varianceIQD = roundIQD(params.actualCountedIQD - params.expectedBalanceIQD);
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'dailyClosings', id), {
      closingDate: params.closingDate,
      openingBalanceIQD: roundIQD(params.openingBalanceIQD),
      cashSalesIQD: roundIQD(params.cashSalesIQD),
      debtCollectionsIQD: roundIQD(params.debtCollectionsIQD),
      cashPurchasesIQD: roundIQD(params.cashPurchasesIQD),
      expensesIQD: roundIQD(params.expensesIQD),
      refundsIQD: roundIQD(params.refundsIQD),
      withdrawalsIQD: roundIQD(params.withdrawalsIQD),
      expectedBalanceIQD: roundIQD(params.expectedBalanceIQD),
      actualCountedIQD: roundIQD(params.actualCountedIQD),
      varianceIQD,
      notes: params.notes.trim().slice(0, 500),
      closedByUid: params.actor.uid,
      closedByName: params.actor.displayName.slice(0, 120),
      createdAt: serverTimestamp(),
    });
    batch.set(
      doc(db, 'auditLogs', generateId('aud')),
      buildAuditDoc(params.actor, 'DAILY_CLOSING', 'dailyClosing', id, `إغلاق يوم ${params.closingDate} — الفرق: ${varianceIQD.toLocaleString('en-US')} د.ع`),
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `dailyClosings/${id}`);
  }
}

/** Update user role & active status (Admin only) */
export async function updateUserAccess(
  targetUser: UserProfile,
  updates: { role: UserRole; active: boolean },
  actor: ActorContext,
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', targetUser.id), {
      role: updates.role,
      active: updates.active,
      updatedAt: serverTimestamp(),
    });
    batch.set(
      doc(db, 'auditLogs', generateId('aud')),
      buildAuditDoc(
        actor,
        'UPDATE_USER_ROLE',
        'user',
        targetUser.id,
        `تعديل صلاحية المستخدم ${targetUser.email} إلى ${updates.role} (${updates.active ? 'مفعل' : 'معطل'})`,
      ),
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUser.id}`);
  }
}

export async function archiveProduct(product: Product, archived: boolean, actor: ActorContext): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'products', product.id), {
      archived,
      updatedAt: serverTimestamp(),
    });
    batch.set(
      doc(db, 'auditLogs', generateId('aud')),
      buildAuditDoc(actor, archived ? 'ARCHIVE_PRODUCT' : 'RESTORE_PRODUCT', 'product', product.id, `${archived ? 'أرشفة' : 'استعادة'} المنتج: ${product.nameAr}`),
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `products/${product.id}`);
  }
}

export async function deleteProductAdmin(productId: string, productName: string, actor: ActorContext): Promise<void> {
  try {
    await deleteDoc(doc(db, 'products', productId));
    await setDoc(
      doc(db, 'auditLogs', generateId('aud')),
      buildAuditDoc(actor, 'DELETE_PRODUCT', 'product', productId, `حذف المنتج: ${productName}`),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `products/${productId}`);
  }
}

export async function updateCustomerSimple(
  id: string,
  updates: { name: string; phone?: string; address?: string; customerType: SaleType; notes?: string },
): Promise<void> {
  try {
    await updateDoc(doc(db, 'customers', id), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `customers/${id}`);
  }
}

/**
 * Explicit user-triggered sample data loader (<= 10 core starter docs, guarded by settings.seeded).
 * Never runs automatically on mount or empty snapshot.
 */
export async function seedStarterCatalog(actor: ActorContext): Promise<void> {
  const settingsSnap = await getDoc(doc(db, 'settings', 'store'));
  if (settingsSnap.exists() && settingsSnap.data()?.seeded === true) {
    return;
  }

  const batch = writeBatch(db);
  const supId = 'sup_starter_1';
  const custId = 'cust_starter_1';

  batch.set(doc(db, 'suppliers', supId), {
    name: 'شركة النخبة لتجهيزات السيارات',
    phone: '07701234567',
    address: 'الموصل - المنطقة الصناعية',
    totalPurchasesIQD: 0,
    totalPaidIQD: 0,
    balanceIQD: 0,
    notes: 'مورد معتمد لمواد التلميع والغسيل (بيانات تجريبية)',
    createdByUid: actor.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'customers', custId), {
    name: 'مغسلة السريع الملكية',
    phone: '07509876543',
    address: 'الموصل - حي الزهور',
    customerType: 'wholesale',
    totalPurchasesIQD: 0,
    totalPaidIQD: 0,
    balanceIQD: 0,
    notes: 'عميل جملة (بيانات تجريبية)',
    createdByUid: actor.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const starterProducts = [
    {
      id: 'prod_ceramic_01',
      nameAr: 'شمع سيراميك سريع اللمعان 500 مل',
      nameEn: 'Ceramic Quick Gloss Wax 500ml',
      sku: 'RL-CW-500',
      barcode: '6281001000011',
      category: 'الحماية والسيراميك',
      subCategory: 'طلاء سيراميك',
      brand: 'Red Line Pro',
      unit: 'عبوة',
      unitCostIQD: 15000,
      retailPriceIQD: 25000,
      wholesalePriceIQD: 20000,
      tieredPrices: [
        { minQty: 5, priceIQD: 21000, label: 'جملة أول' },
        { minQty: 10, priceIQD: 19000, label: 'جملة ثانٍ' },
      ],
      currentQty: 24,
      minStock: 6,
      storageLocation: 'رف A1',
      imageUrl: DEFAULT_PRODUCT_IMAGES[0],
    },
    {
      id: 'prod_foam_02',
      nameAr: 'شامبو رغوة ثلجية مركز 1 لتر',
      nameEn: 'Snow Foam Wash Shampoo 1L',
      sku: 'RL-SF-1000',
      barcode: '6281001000028',
      category: 'الغسيل والشامبو',
      subCategory: 'شامبو خارجي',
      brand: 'Red Line Pro',
      unit: 'لتر',
      unitCostIQD: 9000,
      retailPriceIQD: 16000,
      wholesalePriceIQD: 12500,
      tieredPrices: [
        { minQty: 6, priceIQD: 13000, label: 'جملة أول' },
        { minQty: 12, priceIQD: 11500, label: 'كرتون كامل' },
      ],
      currentQty: 18,
      minStock: 5,
      storageLocation: 'رف A2',
      imageUrl: DEFAULT_PRODUCT_IMAGES[1],
    },
    {
      id: 'prod_micro_03',
      nameAr: 'طقم مناشف مايكروفايبر فاخرة (3 قطع)',
      nameEn: 'Plush Microfiber Towel Set (3pcs)',
      sku: 'RL-MF-300',
      barcode: '6281001000035',
      category: 'المناشف والإكسسوارات',
      subCategory: 'مناشف تجفيف',
      brand: 'Red Line Detail',
      unit: 'مجموعة',
      unitCostIQD: 7500,
      retailPriceIQD: 14000,
      wholesalePriceIQD: 10500,
      tieredPrices: [{ minQty: 5, priceIQD: 10000, label: 'جملة' }],
      currentQty: 4,
      minStock: 8,
      storageLocation: 'رف B1',
      imageUrl: DEFAULT_PRODUCT_IMAGES[2],
    },
    {
      id: 'prod_tire_04',
      nameAr: 'جل ملمع إطارات مع إسفنجة تطبيق',
      nameEn: 'Tire Shine Gel with Applicator',
      sku: 'RL-TS-400',
      barcode: '6281001000042',
      category: 'العناية بالإطارات والجنوط',
      subCategory: 'ملمع إطارات',
      brand: 'Red Line Pro',
      unit: 'عبوة',
      unitCostIQD: 8000,
      retailPriceIQD: 15000,
      wholesalePriceIQD: 11500,
      tieredPrices: [{ minQty: 6, priceIQD: 11000, label: 'جملة' }],
      currentQty: 0,
      minStock: 5,
      storageLocation: 'رف C1',
      imageUrl: DEFAULT_PRODUCT_IMAGES[3],
    },
  ];

  for (const p of starterProducts) {
    batch.set(doc(db, 'products', p.id), {
      ...p,
      manufacturer: 'Red Line Care',
      description: 'منتج تجريبي قابل للتعديل أو الأرشفة.',
      pcsPerCarton: 12,
      purchasePrice: Math.round((p.unitCostIQD / 1500) * 100) / 100,
      purchaseCurrency: 'USD',
      exchangeRateUsed: 1500,
      reservedQty: 0,
      totalPurchased: p.currentQty,
      totalSold: 0,
      totalReturned: 0,
      supplierId: supId,
      supplierName: 'شركة النخبة لتجهيزات السيارات',
      notes: 'بيانات تجريبية أولية',
      archived: false,
      createdByUid: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'exchangeRates', 'fx_starter_1'), {
    rate: 1500,
    notes: 'سعر الصرف الافتراضي عند تهيئة النظام',
    setByUid: actor.uid,
    setByName: actor.displayName.slice(0, 120),
    createdAt: serverTimestamp(),
  });

  batch.set(
    doc(db, 'settings', 'store'),
    {
      storeName: 'RED LINE',
      phone: '',
      address: 'الموصل - العراق',
      baseCurrency: 'IQD',
      secondaryCurrency: 'USD',
      defaultExchangeRate: 1500,
      costingMethod: 'moving_weighted_average',
      defaultMinStock: 5,
      invoiceHeaderNote: 'إكسسوارات السيارات ومنتجات العناية والتنظيف',
      invoiceFooterNote: 'شكراً لتسوقكم من RED LINE — نعتز بثقتكم',
      paperSize: '80mm',
      barcodeFormat: 'CODE128',
      seeded: true,
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );

  await batch.commit();
}
