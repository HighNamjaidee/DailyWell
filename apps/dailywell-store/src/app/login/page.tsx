'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, LockKeyhole } from 'lucide-react';
import { apiRequest, setSession, type AuthSession } from '@/lib/api';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      const session = await apiRequest<AuthSession>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setSession(session);
      router.push('/backoffice');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'ไม่สามารถเข้าสู่ระบบได้');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center px-5">
      <section className="dw-card dw-cut-rule w-full max-w-md p-6">
        <div className="mb-8 flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-[var(--radius-elem)] bg-[var(--accent)] text-[var(--on-accent)]">
            <LockKeyhole className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-semibold text-[var(--text-secondary)]">DAILYWELL</p>
            <h1 className="text-xl font-semibold">เข้าสู่ระบบร้าน</h1>
          </div>
        </div>

        <form className="space-y-4" onSubmit={onSubmit}>
          <label className="block">
            <span className="mb-2 block text-sm font-semibold">อีเมล</span>
            <input className="h-12 w-full rounded-[var(--radius-elem)] border border-[color-mix(in_srgb,var(--text-secondary)_20%,transparent)] bg-[var(--bg-surface)] px-4" value={email} onChange={(event) => setEmail(event.target.value)} type="email" autoComplete="username" />
          </label>

          <label className="block">
            <span className="mb-2 block text-sm font-semibold">รหัสผ่าน</span>
            <div className="relative">
              <input className="h-12 w-full rounded-[var(--radius-elem)] border border-[color-mix(in_srgb,var(--text-secondary)_20%,transparent)] bg-[var(--bg-surface)] px-4 pr-12" value={password} onChange={(event) => setPassword(event.target.value)} type={showPassword ? 'text' : 'password'} autoComplete="current-password" />
              <button type="button" className="absolute right-2 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center" onClick={() => setShowPassword((current) => !current)} aria-label={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}>
                {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
              </button>
            </div>
          </label>

          {error && <p className="text-sm font-semibold text-red-700" role="alert">{error}</p>}
          <button className="dw-primary h-12 w-full font-semibold" disabled={loading} type="submit">
            {loading ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบ'}
          </button>
        </form>
      </section>
    </main>
  );
}
