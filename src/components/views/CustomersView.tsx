import React, { useState } from 'react';
import { Banknote, Plus } from 'lucide-react';
import type { Customer, CustomerPayment, Sale, SaleType } from '../../types/erp';
import { formatDateTime, formatIQD, PAYMENT_METHOD_LABELS } from '../../utils/formatters';
import { recordCustomerPayment, saveCustomer, type ActorContext } from '../../firebase/erpService';
import { Modal } from '../common/Modal';

interface CustomersViewProps {
  actor: ActorContext;
  customers: Customer[];
  sales: Sale[];
  customerPayments: CustomerPayment[];
  onRefresh: () => Promise<void>;
  notify: (msg: string, type?: 'success' | 'error') => void;
}

export function CustomersView({
  actor,
  customers,
  sales,
  customerPayments,
  onRefresh,
  notify,
}: CustomersViewProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [customerType, setCustomerType] = useState<SaleType>('retail');
  const [notes, setNotes] = useState('');

  const [collectCust, setCollectCust] = useState<Customer | null>(null);
  const [collectAmt, setCollectAmt] = useState(0);
  const [collectMethod, setCollectMethod] = useState<'cash' | 'transfer' | 'card'>('cash');
  const [collectNotes, setCollectNotes] = useState('');
  const [statementCust, setStatementCust] = useState<Customer | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await saveCustomer({ name, phone, address, customerType, notes }, null, actor);
    setFormOpen(false);
    setName('');
    setPhone('');
    setAddress('');
    setNotes('');
    notify('تمت إضافة الزبون بنجاح.');
    await onRefresh();
  };

  const handleCollect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!collectCust || collectAmt <= 0) return;
    await recordCustomerPayment({
      customerId: collectCust.id,
      amountIQD: collectAmt,
      paymentMethod: collectMethod,
      notes: collectNotes,
      actor,
    });
    setCollectCust(null);
    setCollectAmt(0);
    setCollectNotes('');
    notify('تم تسجيل الدفعة وتحديث رصيد الزبون والصندوق (دون احتساب ربح مكرر).');
    await onRefresh();
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-950">إدارة الزبائن والذمم</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            إجمالي المبالغ المستحقة لدى الزبائن:{' '}
            <span className="font-mono font-bold text-red-600 tabular-nums">
              {formatIQD(customers.reduce((s, c) => s + Math.max(0, c.balanceIQD), 0))}
            </span>
          </p>
        </div>
        <button
          type="button"
          onClick={() => setFormOpen(true)}
          className="h-11 px-5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm font-bold flex items-center gap-2 whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-4 h-4" /> زبون جديد
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <th className="py-3 px-4 text-right font-bold">اسم الزبون</th>
                <th className="py-3 px-3 text-right font-bold">النوع</th>
                <th className="py-3 px-3 text-right font-bold">الهاتف / العنوان</th>
                <th className="py-3 px-3 text-left font-bold">إجمالي المشتريات</th>
                <th className="py-3 px-3 text-left font-bold">المدفوع</th>
                <th className="py-3 px-3 text-left font-bold">الذمة المتبقية</th>
                <th className="py-3 px-4 text-left font-bold">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {customers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-500">لا يوجد زبائن مسجلون بعد.</td>
                </tr>
              ) : (
                customers.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-bold text-slate-950">{c.name}</td>
                    <td className="py-3 px-3 text-xs text-slate-700">{c.customerType === 'wholesale' ? 'جملة' : 'مفرد'}</td>
                    <td className="py-3 px-3 text-xs text-slate-600">
                      <div className="font-mono" dir="ltr">{c.phone || '—'}</div>
                      <div>{c.address || ''}</div>
                    </td>
                    <td className="py-3 px-3 text-left font-mono text-xs tabular-nums">{formatIQD(c.totalPurchasesIQD)}</td>
                    <td className="py-3 px-3 text-left font-mono text-xs text-emerald-700 tabular-nums">{formatIQD(c.totalPaidIQD)}</td>
                    <td className="py-3 px-3 text-left font-mono text-xs font-bold text-red-600 tabular-nums">{formatIQD(c.balanceIQD)}</td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setStatementCust(c)}
                          className="text-xs font-semibold text-slate-700 hover:underline"
                        >
                          كشف حساب
                        </button>
                        {c.balanceIQD > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setCollectCust(c);
                              setCollectAmt(c.balanceIQD);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-slate-950 text-white text-xs font-semibold flex items-center gap-1 hover:bg-red-600"
                          >
                            <Banknote className="w-3.5 h-3.5" /> تحصيل دفعة
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title="إضافة زبون جديد" size="sm">
        <form onSubmit={handleSave} className="space-y-4">
          <input required placeholder="اسم الزبون *" value={name} onChange={(e) => setName(e.target.value)} className="w-full h-11 px-3 rounded-lg border border-slate-300 text-sm" />
          <input placeholder="رقم الهاتف" value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" className="w-full h-11 px-3 rounded-lg border border-slate-300 text-sm font-mono" />
          <input placeholder="العنوان" value={address} onChange={(e) => setAddress(e.target.value)} className="w-full h-11 px-3 rounded-lg border border-slate-300 text-sm" />
          <select value={customerType} onChange={(e) => setCustomerType(e.target.value as SaleType)} className="w-full h-11 px-3 rounded-lg border border-slate-300 bg-white text-sm">
            <option value="retail">زبون مفرد</option>
            <option value="wholesale">زبون جملة</option>
          </select>
          <input placeholder="ملاحظات" value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full h-11 px-3 rounded-lg border border-slate-300 text-sm" />
          <button type="submit" className="w-full h-11 bg-red-600 text-white rounded-lg font-bold text-sm">حفظ الزبون</button>
        </form>
      </Modal>

      <Modal open={Boolean(collectCust)} onClose={() => setCollectCust(null)} title={`تحصيل دفعة من: ${collectCust?.name || ''}`} size="sm">
        <form onSubmit={handleCollect} className="space-y-4">
          <div className="text-xs text-slate-600">الذمة الحالية: <strong className="font-mono text-red-600">{formatIQD(collectCust?.balanceIQD)}</strong></div>
          <input required type="number" min={1} value={collectAmt} onChange={(e) => setCollectAmt(Number(e.target.value) || 0)} className="w-full h-11 px-3 rounded-lg border border-slate-300 font-mono text-sm" />
          <select value={collectMethod} onChange={(e) => setCollectMethod(e.target.value as 'cash' | 'transfer' | 'card')} className="w-full h-11 px-3 rounded-lg border border-slate-300 bg-white text-sm">
            <option value="cash">نقداً (يُضاف إلى الصندوق)</option>
            <option value="transfer">تحويل</option>
            <option value="card">بطاقة</option>
          </select>
          <input placeholder="ملاحظات" value={collectNotes} onChange={(e) => setCollectNotes(e.target.value)} className="w-full h-11 px-3 rounded-lg border border-slate-300 text-sm" />
          <button type="submit" className="w-full h-11 bg-slate-950 text-white rounded-lg font-bold text-sm hover:bg-red-600">تأكيد الاستلام</button>
        </form>
      </Modal>

      <Modal open={Boolean(statementCust)} onClose={() => setStatementCust(null)} title={`كشف حساب الزبون: ${statementCust?.name || ''}`} size="lg">
        {statementCust && (
          <div className="space-y-5 text-xs">
            <div>
              <h3 className="font-bold text-slate-800 mb-2">سجل الفواتير</h3>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {sales.filter((s) => s.customerId === statementCust.id).map((s) => (
                  <div key={s.id} className="p-3 flex justify-between">
                    <span className="font-mono font-bold">{s.invoiceNumber}</span>
                    <span>{s.saleDate} · {PAYMENT_METHOD_LABELS[s.paymentMethod]}</span>
                    <span className="font-mono font-bold">{formatIQD(s.totalIQD)}</span>
                  </div>
                ))}
                {sales.filter((s) => s.customerId === statementCust.id).length === 0 && (
                  <p className="p-4 text-center text-slate-500">لا توجد فواتير مسجلة لهذا الزبون.</p>
                )}
              </div>
            </div>
            <div>
              <h3 className="font-bold text-slate-800 mb-2">سجل الدفعات المستلمة</h3>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {customerPayments.filter((p) => p.customerId === statementCust.id).map((p) => (
                  <div key={p.id} className="p-3 flex justify-between">
                    <span>{PAYMENT_METHOD_LABELS[p.paymentMethod]} · {p.notes || 'دفعة'}</span>
                    <span>{formatDateTime(p.createdAt)}</span>
                    <span className="font-mono font-bold text-emerald-700">{formatIQD(p.amountIQD)}</span>
                  </div>
                ))}
                {customerPayments.filter((p) => p.customerId === statementCust.id).length === 0 && (
                  <p className="p-4 text-center text-slate-500">لا توجد دفعات مستلمة بعد.</p>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
