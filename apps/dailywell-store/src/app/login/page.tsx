'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  Leaf,
  Lock,
  ShieldCheck,
  User,
  UserCheck,
} from 'lucide-react';
import { apiRequest, setSession, type AuthSession } from '@/lib/api';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState(() =>
    typeof window === 'undefined' ? '' : window.localStorage.getItem('dailywell-remembered-user') ?? '',
  );
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [rememberUser, setRememberUser] = useState(true);
  const [showResetHelp, setShowResetHelp] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      const session = await apiRequest<AuthSession>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      if (rememberUser) {
        window.localStorage.setItem('dailywell-remembered-user', email);
      } else {
        window.localStorage.removeItem('dailywell-remembered-user');
      }
      setSession(session);
      router.push('/backoffice');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'ไม่สามารถเข้าสู่ระบบได้');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="relative min-h-screen overflow-hidden">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -left-24 -top-24 h-96 w-96 rounded-full bg-[var(--accent)] opacity-[0.10] blur-3xl" />
        <div className="absolute -bottom-32 -right-24 h-[28rem] w-[28rem] rounded-full bg-[var(--cut-accent)] opacity-[0.18] blur-3xl" />
      </div>

      <div className="relative mx-auto flex min-h-screen w-full max-w-5xl flex-col justify-center px-4 py-6 sm:px-6 sm:py-8">
        <header className="mb-5 flex items-center gap-3">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[linear-gradient(135deg,var(--accent),var(--brand-600))] text-[var(--on-accent)] shadow-sm">
            <Leaf className="h-6 w-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-lg font-bold tracking-tight sm:text-xl">DailyWell</span>
              <span className="rounded-full border border-[var(--cut-border)] bg-[var(--cut-soft)] px-2 py-0.5 text-xs font-semibold">
                Design System v2.0
              </span>
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">Bestie&apos;s house (BHouse) • ระบบจัดการร้านค้าและจุดขาย</p>
          </div>
        </header>

        <section className="dw-card mb-5 flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-4">
          <div className="flex items-center gap-3 sm:gap-5">
            <div className="flex items-center gap-2.5">
              <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[var(--accent)] text-xs font-bold text-[var(--on-accent)]">1</div>
              <div>
                <p className="text-xs font-bold sm:text-sm">ยืนยันตัวตนผู้ใช้งาน</p>
                <p className="hidden text-[11px] text-[var(--text-secondary)] sm:block">อีเมล/รหัสผ่าน</p>
              </div>
            </div>
            <div className="h-0.5 w-8 rounded-full bg-[var(--border-soft)] sm:w-14" />
            <div className="flex items-center gap-2.5">
              <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-[var(--border-soft)] bg-[var(--bg-subtle)] text-xs font-bold text-[var(--text-muted)]">2</div>
              <div>
                <p className="text-xs font-bold text-[var(--text-muted)] sm:text-sm">เลือกรหัสร้านค้าและสาขา</p>
                <p className="hidden text-[11px] text-[var(--text-muted)] sm:block">แสดงเฉพาะสิทธิ์ที่ได้รับอนุญาต</p>
              </div>
            </div>
          </div>
          <span className="flex self-end items-center gap-1 rounded-full border border-[var(--cut-border)] bg-[var(--cut-soft)] px-2.5 py-1 text-[11px] font-semibold sm:self-auto">
            <ShieldCheck className="h-3.5 w-3.5" />
            SRS v3.3 • Identity-First
          </span>
        </section>

        <section className="mx-auto w-full max-w-xl">
          <div className="dw-card dw-stacked space-y-5 p-5 sm:p-7">
            <div className="space-y-1.5 text-center">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--cut-border)] bg-[var(--cut-soft)] px-2.5 py-0.5 text-xs font-semibold">
                <UserCheck className="h-3.5 w-3.5" />
                ขั้นตอนที่ 1 จาก 2
              </span>
              <h1 className="text-xl font-bold tracking-tight sm:text-2xl">เข้าสู่ระบบ DailyWell</h1>
              <p className="text-xs text-[var(--text-secondary)] sm:text-sm">
                กรุณายืนยันตัวตนก่อน เพื่อเลือกรหัสร้านค้าและสาขาของคุณในขั้นตอนถัดไป
              </p>
            </div>

            <div className="h-0.5 w-full rounded-full bg-gradient-to-r from-[var(--cut-accent)] to-transparent" />

            {(error || showResetHelp) && (
              <div className="flex items-start gap-2.5 rounded-xl border border-red-700/25 bg-red-700/[0.08] p-3.5 text-xs text-red-700 sm:text-sm" role="alert">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
                <div>
                  <p className="font-bold">{showResetHelp ? 'วิธีรีเซ็ตรหัสผ่าน' : 'ไม่สามารถยืนยันตัวตนได้'}</p>
                  <p className="mt-0.5 text-xs opacity-90">
                    {showResetHelp
                      ? 'สำหรับพนักงานสาขา กรุณาแจ้ง Owner หรือ Manager เพื่อขอรีเซ็ตรหัสผ่าน'
                      : error}
                  </p>
                </div>
              </div>
            )}

            <form className="space-y-4" onSubmit={onSubmit}>
              <label className="block">
                <span className="mb-1.5 block text-xs font-bold text-[var(--text-secondary)]">อีเมล หรือ ชื่อผู้ใช้งาน</span>
                <div className="relative">
                  <User className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    className="dw-input h-12 w-full pl-10 pr-3 text-sm"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    type="text"
                    placeholder="เช่น owner@bhouse.co.th"
                    autoComplete="username"
                    required
                  />
                </div>
              </label>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor="login-password" className="text-xs font-bold text-[var(--text-secondary)]">รหัสผ่าน</label>
                  <button
                    type="button"
                    className="text-xs font-semibold text-[var(--accent-hover)] hover:underline"
                    onClick={() => setShowResetHelp((current) => !current)}
                  >
                    ลืมรหัสผ่าน?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    id="login-password"
                    className="dw-input h-12 w-full pl-10 pr-11 text-sm"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    type={showPassword ? 'text' : 'password'}
                    placeholder="กรอกรหัสผ่านของคุณ"
                    autoComplete="current-password"
                    required
                  />
                  <button
                    type="button"
                    className="absolute right-3 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-[var(--text-secondary)] hover:bg-black/5"
                    onClick={() => setShowPassword((current) => !current)}
                    aria-label={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between pt-0.5 text-xs">
                <label className="inline-flex cursor-pointer select-none items-center gap-2">
                  <input
                    type="checkbox"
                    checked={rememberUser}
                    onChange={(event) => setRememberUser(event.target.checked)}
                    className="h-4 w-4 rounded accent-[var(--accent)]"
                  />
                  <span className="text-[var(--text-secondary)]">จำชื่อผู้ใช้งานไว้ในเครื่องนี้</span>
                </label>
                <span className="hidden font-medium text-[var(--text-muted)] sm:inline">SSL/TLS Encrypted</span>
              </div>

              <button className="dw-primary flex h-12 w-full items-center justify-center gap-2 text-sm font-bold sm:text-base" disabled={loading} type="submit">
                <span>{loading ? 'กำลังยืนยันตัวตน...' : 'ยืนยันตัวตนเพื่อไปขั้นต่อไป'}</span>
                {!loading && <ArrowRight className="h-5 w-5" />}
              </button>
            </form>

          </div>
        </section>
      </div>
    </main>
  );
}
