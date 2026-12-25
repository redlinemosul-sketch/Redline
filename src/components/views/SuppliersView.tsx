import React, { useState } from 'react';
import { Banknote, Plus } from 'lucide-react';
import type { Purchase, Supplier, SupplierPayment } from '../../types/erp';
import { formatDateTime, formatIQD, PAYMENT_METHOD_LABELS } from '../../utils/formatters';
import { recordSupplierPayment, saveSupplier, type ActorContext } from '../../firebase/erpService';
import { Modal } from '../common/Modal';

interface SuppliersViewProps {
  actor: ActorContext;
  suppliers: Supplier[];
  purchases: Purchase[];
  supplierPayments: SupplierPayment[];
  onRefresh: () => Promise<void>;
  notify: (msg: string, type?: 'success' | 'error') => void;
}

export function SuppliersView({
  actor,
  suppliers,
  purchases,
  supplierPayments,
  onRefresh,
  notify,
}: SuppliersViewProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');

  const [paySupplier, setPaySupplier] = useState<Supplier | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState<'cash' | 'transfer' | 'card'>('cash');
  const [payNotes, setPayNotes] = useState('');

  const [statementSupplier, setStatementSupplier] = useState<Supplier | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await saveSupplier({ name, phone, address, notes }, null, actor);
    setFormOpen(false);
    setName('');
    setPhone('');
    setAddress('');
    setNotes('');
    notify('تمت إضافة المورد بنجاح.');
    await onRefresh();
  };

  const handlePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paySupplier || payAmount <= 0) return;
    await recordSupplierPayment({
      supplierId: paySupplier.id,
      amountIQD: payAmount,
      paymentMethod: payMethod,
      notes: payNotes,
      actor,
    });
    setPaySupplier(null);
    setPayAmount(0);
    setPayNotes('');
    notify('تم تسجيل دفعة المورد وتحديث رصيده.');
    await onRefresh();
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-950">إدارة الموردين</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            إجمالي الديون المستحقة للموردين:{' '}
            <span className="font-mono font-bold text-red-600 tabular-nums">
              {formatIQD(suppliers.reduce((s, x) => s + Math.max(0, x.balanceIQD), 0))}
            </span>
          </p>
        </div>
        <button
          type="button"
          onClick={() => setFormOpen(true)}
          className="h-11 px-5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm font-bold flex items-center gap-2 whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-4 h-4" /> مورد جديد
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <th className="py-3 px-4 text-right font-bold">اسم المورد</th>
                <th className="py-3 px-3 text-right font-bold">الهاتف / العنوان</th>
                <th className="py-3 px-3 text-left font-bold">إجمالي المشتريات</th>
                <th className="py-3 px-3 text-left font-bold">المدفوع</th>
                <th className="py-3 px-3 text-left font-bold">المتبقي له</th>
                <th className="py-3 px-4 text-left font-bold">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {suppliers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-500">لا يوجد موردون مسجلون بعد.</td>
                </tr>
              ) : (
                suppliers.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-bold text-slate-950">{s.name}</td>
                    <td className="py-3 px-3 text-xs text-slate-600">
                      <div className="font-mono" dir="ltr">{s.phone || '—'}</div>
                      <div>{s.address || ''}</div>
                    </td>
                    <td className="py-3 px-3 text-left font-mono text-xs tabular-nums">{formatIQD(s.totalPurchasesIQD)}</td>
                    <td className="py-3 px-3 text-left font-mono text-xs text-emerald-700 tabular-nums">{formatIQD(s.totalPaidIQD)}</td>
                    <td className="py-3 px-3 text-left font-mono text-xs font-bold text-red-600 tabular-nums">{formatIQD(s.balanceIQD)}</td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setStatementSupplier(s)}
                          className="text-xs font-semibold text-slate-700 hover:underline"
                        >
                          كشف حساب
                        </button>
                        {s.balanceIQD > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setPaySupplier(s);
                              setPayAmount(s.balanceIQD);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-slate-950 text-white text-xs font-semibold flex items-center gap-1 hover:bg-red-600"
                          >
                            <Banknote className="w-3.5 h-3.5" /> تسديد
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

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title="إضافة مورد جديد" size="sm">
        <form onSubmit={handleSave} className="space-y-4">
          <input required placeholder="اسم المورد *" value={name} onChange={(e) => setName(e.target.value)} className="w-full h-11 px-3 rounded-lg border border-slate-300 text-sm" />
          <input placeholder="رقم الهاتف" value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" className="w-full h-11 px-3 rounded-lg border border-slate-300 text-sm font-mono" />
          <input placeholder="العنوان" value={address} onChange={(e) => setAddress(e.target.value)} className="w-full h-11 px-3 rounded-lg border border-slate-300 text-sm" />
          <input placeholder="ملاحظات" value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full h-11 px-3 rounded-lg border border-slate-300 text-sm" />
          <button type="submit" className="w-full h-11 bg-red-600 text-white rounded-lg font-bold text-sm">حفظ المورد</button>
        </form>
      </Modal>

      <Modal open={Boolean(paySupplier)} onClose={() => setPaySupplier(null)} title={`تسديد دفعة للمورد: ${paySupplier?.name || ''}`} size="sm">
        <form onSubmit={handlePayment} className="space-y-4">
          <div className="text-xs text-slate-600">الرصيد المتبقي: <strong className="font-mono text-red-600">{formatIQD(paySupplier?.balanceIQD)}</strong></div>
          <input required type="number" min={1} value={payAmount} onChange={(e) => setPayAmount(Number(e.target.value) || 0)} className="w-full h-11 px-3 rounded-lg border border-slate-300 font-mono text-sm" />
          <select value={payMethod} onChange={(e) => setPayMethod(e.target.value as 'cash' | 'transfer' | 'card')} className="w-full h-11 px-3 rounded-lg border border-slate-300 bg-white text-sm">
            <option value="cash">نقداً (يُخصم من الصندوق)</option>
            <option value="transfer">تحويل</option>
            <option value="card">بطاقة</option>
          </select>
          <input placeholder="ملاحظات الدفعة" value={payNotes} onChange={(e) => setPayNotes(e.target.value)} className="w-full h-11 px-3 rounded-lg border border-slate-300 text-sm" />
          <button type="submit" className="w-full h-11 bg-slate-950 text-white rounded-lg font-bold text-sm hover:bg-red-600">تأكيد الدفعة</button>
        </form>
      </Modal>

      <Modal open={Boolean(statementSupplier)} onClose={() => setStatementSupplier(null)} title={`كشف حساب المورد: ${statementSupplier?.name || ''}`} size="lg">
        {statementSupplier && (
          <div className="space-y-5 text-xs">
            <div>
              <h3 className="font-bold text-slate-800 mb-2">فواتير الشراء</h3>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {purchases.filter((p) => p.supplierId === statementSupplier.id).map((p) => (
                  <div key={p.id} className="p-3 flex justify-between">
                    <span className="font-mono font-bold">{p.invoiceNumber}</span>
                    <span>{formatDateTime(p.createdAt)}</span>
                    <span className="font-mono font-bold">{formatIQD(p.totalIQD)}</span>
                  </div>
                ))}
                {purchases.filter((p) => p.supplierId === statementSupplier.id).length === 0 && (
                  <p className="p-4 text-center text-slate-500">لا توجد مشتريات مسجلة.</p>
                )}
              </div>
            </div>
            <div>
              <h3 className="font-bold text-slate-800 mb-2">سجل الدفعات</h3>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {supplierPayments.filter((p) => p.supplierId === statementSupplier.id).map((p) => (
                  <div key={p.id} className="p-3 flex justify-between">
                    <span>{PAYMENT_METHOD_LABELS[p.paymentMethod]} · {p.notes || 'دفعة'}</span>
                    <span>{formatDateTime(p.createdAt)}</span>
                    <span className="font-mono font-bold text-emerald-700">{formatIQD(p.amountIQD)}</span>
                  </div>
                ))}
                {supplierPayments.filter((p) => p.supplierId === statementSupplier.id).length === 0 && (
                  <p className="p-4 text-center text-slate-500">لا توجد دفعات مسجلة.</p>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
