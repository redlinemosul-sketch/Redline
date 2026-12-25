import React, { useState } from 'react';
import { LogOut, ShieldCheck } from 'lucide-react';
import { HERO_LOGIN_IMAGE } from '../utils/formatters';

interface LoginViewProps {
  onSignIn: () => Promise<void>;
  error?: string;
  loading?: boolean;
  pendingApprovalEmail?: string | null;
  onSignOut?: () => Promise<void>;
}

export function LoginView({
  onSignIn,
  error,
  loading,
  pendingApprovalEmail,
  onSignOut,
}: LoginViewProps) {
  const [heroFailed, setHeroFailed] = useState(false);

  return (
    <div className="min-h-screen bg-obsidian-950 text-white grid lg:grid-cols-12" dir="rtl">
      {/* Form Column */}
      <div className="lg:col-span-5 flex flex-col justify-between p-8 sm:p-12 lg:p-14 bg-obsidian-950 border-l border-obsidian-800">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-red-600 flex items-center justify-center font-extrabold text-white tracking-tighter text-lg">
              RL
            </div>
            <div>
              <div className="text-lg font-extrabold tracking-wide leading-tight">RED LINE</div>
              <div className="text-xs text-slate-400">نظام إدارة المتجر</div>
            </div>
          </div>
        </div>

        <div className="my-12 max-w-sm">
          {pendingApprovalEmail ? (
            <div className="space-y-5">
              <div className="w-12 h-12 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <h1 className="text-2xl font-bold leading-snug text-balance">
                بانتظار تفعيل الحساب من المدير
              </h1>
              <p className="text-sm text-slate-400 leading-relaxed">
                تم تسجيل دخولك عبر الحساب{' '}
                <span className="font-mono text-white" dir="ltr">
                  {pendingApprovalEmail}
                </span>
                . لأسباب الأمان، يجب أن يقوم مدير المتجر بتفعيل حسابك وتحديد صلاحيتك (مبيعات أو مخزون أو مدير).
              </p>
              {onSignOut && (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800 transition-colors text-sm font-semibold"
                >
                  <LogOut className="w-4 h-4" />
                  تسجيل الخروج
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-6">
              <div>
                <h1 className="text-3xl font-extrabold tracking-tight leading-tight text-balance">
                  الإدارة الشاملة لمتجر العناية بالسيارات
                </h1>
                <p className="text-sm text-slate-400 mt-3 leading-relaxed">
                  منصة محاسبية ومخزنية مترابطة تشمل نقطة البيع السريعة، سعر صرف الدولار، المشتريات، حركة المخزون، والتقارير المالية الدقيقة.
                </p>
              </div>

              {error && (
                <div className="p-3.5 rounded-lg bg-red-950/70 border border-red-700/60 text-red-200 text-sm">
                  {error}
                </div>
              )}

              <button
                type="button"
                onClick={onSignIn}
                disabled={loading}
                className="w-full h-13 px-6 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-base flex items-center justify-center gap-3 transition-colors disabled:opacity-60 cursor-pointer"
              >
                <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81z"
                  />
                </svg>
                {loading ? 'جارٍ تسجيل الدخول...' : 'تسجيل الدخول باستخدام Google'}
              </button>

              <p className="text-xs text-slate-500 leading-relaxed">
                الدخول مقتصر على الموظفين المصرح لهم فقط. تُحفظ جميع البيانات بشكل دائم ومشفر داخل قاعدة البيانات السحابية.
              </p>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between text-xs text-slate-500 border-t border-obsidian-800 pt-5">
          <span>RED LINE ERP</span>
          <span>IQD · USD</span>
        </div>
      </div>

      {/* Visual Column */}
      <div className="hidden lg:block lg:col-span-7 relative overflow-hidden bg-obsidian-900">
        {!heroFailed ? (
          <img
            src={HERO_LOGIN_IMAGE}
            alt="استوديو العناية بالسيارات الفاخر RED LINE"
            referrerPolicy="no-referrer"
            onError={() => setHeroFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-obsidian-900 via-obsidian-950 to-red-950/40" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-black/15" />
        <div className="absolute bottom-12 right-12 left-12">
          <div className="max-w-xl space-y-2">
            <div className="text-xs font-semibold text-red-400">
              المبيعات · المخزون · المشتريات · الأرباح
            </div>
            <h2 className="text-3xl font-extrabold text-white leading-snug text-balance">
              دقة مالية لحظية وسيطرة كاملة على كل قطعة في متجرك
            </h2>
          </div>
        </div>
      </div>
    </div>
  );
}
