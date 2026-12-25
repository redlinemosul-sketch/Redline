import React, { useState } from 'react';
import { Shield, UserCheck } from 'lucide-react';
import type { AuditLog, UserProfile, UserRole } from '../../types/erp';
import { formatDateTime, ROLE_LABELS } from '../../utils/formatters';
import { updateUserAccess, type ActorContext } from '../../firebase/erpService';

interface AuditUsersViewProps {
  actor: ActorContext;
  users: UserProfile[];
  auditLogs: AuditLog[];
  onRefresh: () => Promise<void>;
  notify: (msg: string, type?: 'success' | 'error') => void;
}

export function AuditUsersView({ actor, users, auditLogs, onRefresh, notify }: AuditUsersViewProps) {
  const [tab, setTab] = useState<'users' | 'audit'>('users');

  const handleRoleChange = async (u: UserProfile, role: UserRole) => {
    await updateUserAccess(u, { role, active: u.active }, actor);
    notify(`تم تحديث دور ${u.displayName} إلى ${ROLE_LABELS[role]}.`);
    await onRefresh();
  };

  const handleToggleActive = async (u: UserProfile) => {
    await updateUserAccess(u, { role: u.role, active: !u.active }, actor);
    notify(!u.active ? `تم تفعيل حساب ${u.displayName}.` : `تم إيقاف حساب ${u.displayName}.`);
    await onRefresh();
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-950">المستخدمون وسجل التدقيق</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          تحكم بصلاحيات الموظفين (المدير، المبيعات، المخزون) ومراجعة كل تعديل أو حركة مالية في النظام.
        </p>
      </div>

      <div className="flex gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setTab('users')}
          className={`px-4 py-2 text-xs font-bold rounded-md flex items-center gap-1.5 ${tab === 'users' ? 'bg-white text-slate-950' : 'text-slate-600'}`}
        >
          <UserCheck className="w-3.5 h-3.5" /> المستخدمون ({users.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('audit')}
          className={`px-4 py-2 text-xs font-bold rounded-md flex items-center gap-1.5 ${tab === 'audit' ? 'bg-white text-slate-950' : 'text-slate-600'}`}
        >
          <Shield className="w-3.5 h-3.5" /> سجل التدقيق ({auditLogs.length})
        </button>
      </div>

      {tab === 'users' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="py-3 px-4 text-right font-bold">الاسم</th>
                <th className="py-3 px-3 text-right font-bold">البريد الإلكتروني</th>
                <th className="py-3 px-3 text-center font-bold">الدور</th>
                <th className="py-3 px-3 text-center font-bold">الحالة</th>
                <th className="py-3 px-4 text-left font-bold">إجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => {
                const isSelf = u.uid === actor.uid;
                return (
                  <tr key={u.id}>
                    <td className="py-3 px-4 font-bold text-slate-950">{u.displayName}</td>
                    <td className="py-3 px-3 font-mono text-xs text-slate-600" dir="ltr">{u.email}</td>
                    <td className="py-3 px-3 text-center">
                      <select
                        disabled={isSelf}
                        value={u.role}
                        onChange={(e) => handleRoleChange(u, e.target.value as UserRole)}
                        className="h-9 px-2 rounded border border-slate-300 bg-white text-xs font-semibold disabled:opacity-60"
                      >
                        <option value="admin">المدير العام</option>
                        <option value="sales">موظف المبيعات</option>
                        <option value="inventory">مسؤول المخزون</option>
                      </select>
                    </td>
                    <td className="py-3 px-3 text-center text-xs font-bold">
                      <span className={u.active ? 'text-emerald-700' : 'text-amber-600'}>
                        {u.active ? 'مفعل' : 'بانتظار التفعيل'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-left">
                      {!isSelf && (
                        <button
                          type="button"
                          onClick={() => handleToggleActive(u)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                            u.active ? 'border border-red-200 text-red-600 hover:bg-red-50' : 'bg-slate-950 text-white hover:bg-red-600'
                          }`}
                        >
                          {u.active ? 'تعطيل' : 'تفعيل الحساب'}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4 text-right font-bold">الوقت</th>
                  <th className="py-3 px-3 text-right font-bold">المستخدم</th>
                  <th className="py-3 px-3 text-right font-bold">الإجراء</th>
                  <th className="py-3 px-4 text-right font-bold">التفاصيل</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 px-4 text-slate-500 whitespace-nowrap">{formatDateTime(log.createdAt)}</td>
                    <td className="py-2.5 px-3 font-semibold">{log.userName} ({ROLE_LABELS[log.userRole]})</td>
                    <td className="py-2.5 px-3 font-mono text-slate-700">{log.action}</td>
                    <td className="py-2.5 px-4 text-slate-700">{log.summary}</td>
                  </tr>
                ))}
                {auditLogs.length === 0 && (
                  <tr><td colSpan={4} className="py-10 text-center text-slate-500">لا توجد سجلات تدقيق بعد.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
