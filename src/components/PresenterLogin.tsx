import React, { useState } from 'react';
import { ArrowRight, KeyRound, Lock } from 'lucide-react';
import { presentationSync } from '../services/syncService';
import { AuthSession } from '../types/presentation';

interface PresenterLoginProps {
  onSuccess: (session: AuthSession) => void;
  onCancel: () => void;
}

export const PresenterLogin: React.FC<PresenterLoginProps> = ({
  onSuccess,
  onCancel,
}) => {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const session = await presentationSync.signInWithPasscode(password);
      onSuccess(session);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'كلمة المرور غير صحيحة.';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-between bg-[#FBF9F5] px-4 py-6 text-[#1C1917] sm:px-6">
      <div className="mx-auto w-full max-w-sm">
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex min-h-[44px] items-center gap-2 text-sm font-medium text-stone-600 transition-colors hover:text-[#1C1917] focus-visible:outline-2 focus-visible:outline-[#1E3A8A]"
        >
          <ArrowRight className="h-4 w-4" />
          <span>رجوع</span>
        </button>
      </div>

      <div className="mx-auto my-auto w-full max-w-sm py-6">
        <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#1E3A8A]/10 text-[#1E3A8A]">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-serif text-xl font-bold text-[#1C1917]">
                تسجيل دخول المقدم
              </h1>
              <p className="text-xs text-stone-500">
                أدخل كلمة المرور لفتح أدوات التحكم والعرض
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="presenter-password"
                className="block text-xs font-semibold text-stone-600"
              >
                كلمة المرور
              </label>
              <input
                id="presenter-password"
                type="password"
                required
                autoFocus
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="أدخل كلمة المرور"
                className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-stone-300 bg-[#FBF9F5] px-3.5 py-2.5 text-base text-[#1C1917] placeholder:text-stone-400 focus:border-[#1E3A8A] focus:bg-white focus:outline-none sm:text-sm"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#1E3A8A] px-5 py-3 text-sm font-semibold text-white transition-transform hover:bg-[#172E6E] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <KeyRound className="h-4 w-4" />
              <span>{submitting ? 'جاري التحقق…' : 'دخول'}</span>
            </button>
          </form>
        </div>
      </div>

      <div className="h-10" />
    </div>
  );
};
