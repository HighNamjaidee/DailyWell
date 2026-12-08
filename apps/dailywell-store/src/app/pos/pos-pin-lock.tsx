'use client';

import { useEffect, useState } from 'react';
import { Delete, LockKeyhole, Printer, RefreshCw, ShieldCheck } from 'lucide-react';
import { apiRequest, getSession, type AuthSession } from '@/lib/api';

type Operator = { user_code: string; full_name: string; role_code: string };
type Shift = { shift_code: string; status: string; opened_at: string; opened_by_name?: string } | null;

const roleLabels: Record<string, string> = {
  OWNER: 'เจ้าของร้าน',
  MANAGER: 'ผู้จัดการ',
  CASHIER: 'แคชเชียร์',
};

export function PosPinLock({ onUnlock }: { onUnlock: (session: AuthSession, roleViewAccessToken?: string) => void }) {
  const session = getSession();
  const [operators, setOperators] = useState<Operator[]>([]);
  const [selectedCode, setSelectedCode] = useState(session?.user.userCode ?? '');
  const [shift, setShift] = useState<Shift>(null);
  const [clock, setClock] = useState(() => new Date());
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingData, setLoadingData] = useState(true);
  const [rosterVersion, setRosterVersion] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest<Operator[]>('/auth/pos-operators'),
      apiRequest<Shift>('/pos/shifts/current'),
    ]).then(([staff, currentShift]) => {
      if (!active) return;
      const sorted = [...staff].sort((a, b) => Number(b.user_code === session?.user.userCode) - Number(a.user_code === session?.user.userCode));
      setOperators(sorted);
      setSelectedCode((current) => sorted.some((operator) => operator.user_code === current) ? current : sorted[0]?.user_code ?? '');
      setShift(currentShift);
      setError('');
    }).catch((failure: unknown) => {
      if (active) setError(failure instanceof Error ? failure.message : 'โหลดข้อมูลเครื่อง POS ไม่สำเร็จ');
    }).finally(() => {
      if (active) setLoadingData(false);
    });
    return () => { active = false; };
  }, [session?.user.userCode, rosterVersion]);

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (/^\d$/.test(event.key)) {
        event.preventDefault();
        setPin((current) => current.length < 6 ? current + event.key : current);
      } else if (event.key === 'Backspace') {
        event.preventDefault();
        setPin((current) => current.slice(0, -1));
      } else if (event.key === 'Enter') {
        void unlock();
      }
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  });

  async function unlock() {
    if (loading || !selectedCode || pin.length !== 6) return;
    setLoading(true);
    setError('');
    try {
      const updated = await apiRequest<AuthSession & { roleViewAccessToken?: string }>('/auth/pos-unlock', {
        method: 'POST',
        body: JSON.stringify({ userCode: selectedCode, pin }),
      });
      if (!updated.accessToken || !updated.refreshToken || updated.user?.branchCode !== session?.user.branchCode ||
          updated.user.shopCode !== session?.user.shopCode) {
        throw new Error('เซสชันที่ได้รับไม่ตรงกับร้านหรือสาขาของเครื่อง POS');
      }
      onUnlock(updated, updated.roleViewAccessToken);
    } catch (failure) {
      setPin('');
      setError(failure instanceof Error ? failure.message : 'PIN ไม่ถูกต้อง');
    } finally {
      setLoading(false);
    }
  }

  const selected = operators.find((operator) => operator.user_code === selectedCode);
  const branch = session?.user.branchCode;
  const dateText = clock.toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  const timeText = clock.toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

  function addDigit(digit: string) {
    setError('');
    setPin((current) => current.length < 6 ? current + digit : current);
  }

  return (
    <main className="relative z-50 flex min-h-screen items-center justify-center bg-[var(--bg-app)] px-4 py-6 sm:px-6">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -right-20 -top-20 h-80 w-80 rounded-full bg-[var(--accent)] opacity-10 blur-3xl" />
        <div className="absolute -bottom-24 -left-20 h-96 w-96 rounded-full bg-[var(--cut-accent)] opacity-20 blur-3xl" />
      </div>
      <div className="relative w-full max-w-5xl">
        <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="grid h-12 w-12 place-items-center rounded-2xl bg-[var(--accent)] text-[var(--on-accent)]"><LockKeyhole className="h-6 w-6" /></div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold sm:text-xl">POS Terminal Lock</h1>
                <span className="rounded-full border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1 text-xs font-semibold">{session?.user.shopCode} · {branch}</span>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">เครื่อง POS ประจำสาขา · Session ผูกกับร้านและสาขานี้</p>
            </div>
          </div>
          <span className="rounded-full border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">หน้าจอล็อก</span>
        </header>

        <div className="grid gap-5 lg:grid-cols-5">
          <section className="dw-card flex flex-col justify-between gap-5 p-5 lg:col-span-2">
            <div>
              <div className="flex items-center justify-between gap-3 rounded-xl border-l-4 border-[var(--cut-accent)] bg-[var(--bg-subtle)] p-4">
                <div>
                  <p className="text-xs text-[var(--text-secondary)]">{dateText}</p>
                  <p aria-live="off" className="mt-1 font-mono text-3xl font-bold tracking-tight">{timeText}</p>
                </div>
                <div className="text-right">
                  <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${shift ? 'bg-emerald-500/15 text-emerald-700' : 'bg-amber-500/15 text-amber-800'}`}>
                    {shift ? 'กะเปิดอยู่' : 'ยังไม่เปิดกะ'}
                  </span>
                  <p className="mt-2 text-[11px] text-[var(--text-secondary)]">{shift?.shift_code ?? 'ไม่มี Shift ปัจจุบัน'}</p>
                </div>
              </div>
              <h2 className="mt-5 text-xl font-bold">ปลดล็อก POS / สลับผู้ปฏิบัติงาน</h2>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">เลือกผู้ปฏิบัติงานประจำสาขา {branch} แล้วกรอก PIN เพื่อเริ่มทำงานต่อ</p>
              {shift && <p className="mt-3 text-xs text-[var(--text-secondary)]">เปิดกะโดย {shift.opened_by_name || 'ผู้ปฏิบัติงาน'} · {new Date(shift.opened_at).toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit' })}</p>}

              <div className="my-5 h-0.5 rounded-full bg-gradient-to-r from-[var(--cut-accent)] to-transparent" />
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-xs font-bold text-[var(--text-secondary)]">พนักงานที่เข้าถึงสาขานี้ได้</h3>
                <button type="button" aria-label="โหลดรายชื่อใหม่" disabled={loadingData} onClick={() => { setLoadingData(true); setRosterVersion((version) => version + 1); }} className="rounded-lg p-2 text-[var(--text-secondary)] disabled:opacity-50"><RefreshCw className="h-4 w-4" /></button>
              </div>
              <div className="max-h-64 space-y-2 overflow-y-auto">
                {operators.map((operator) => (
                  <button key={operator.user_code} type="button" aria-pressed={selectedCode === operator.user_code} onClick={() => { setSelectedCode(operator.user_code); setPin(''); setError(''); }} className={`flex min-h-14 w-full items-center gap-3 rounded-xl border p-3 text-left transition ${selectedCode === operator.user_code ? 'border-[var(--accent)] bg-[var(--bg-subtle)] ring-1 ring-[var(--accent)]' : 'border-[var(--border-soft)] bg-[var(--bg-surface)] hover:border-[var(--accent)]'}`}>
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--accent-soft)] font-bold text-[var(--accent)]">{operator.full_name.trim().charAt(0)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{operator.full_name}</span>
                      <span className="text-xs text-[var(--text-secondary)]">{roleLabels[operator.role_code] ?? operator.role_code}</span>
                    </span>
                    {selectedCode === operator.user_code && <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--accent)]" />}
                  </button>
                ))}
                {!loadingData && !operators.length && !error && <p className="rounded-lg bg-[var(--bg-subtle)] p-3 text-sm text-[var(--text-secondary)]">ไม่พบผู้ปฏิบัติงานที่เปิดใช้งานในสาขานี้</p>}
                {loadingData && <p className="p-3 text-sm text-[var(--text-secondary)]">กำลังโหลดข้อมูลสาขา...</p>}
              </div>
            </div>
            <div className="flex items-center justify-between border-t border-[var(--border-soft)] pt-3 text-xs text-[var(--text-secondary)]">
              <span className="flex items-center gap-2"><Printer className="h-4 w-4 text-[var(--accent)]" />เครื่องพิมพ์พร้อมตรวจสอบในหน้าขาย</span>
              <span>สาขา {branch}</span>
            </div>
          </section>

          <section className="dw-card p-5 sm:p-7 lg:col-span-3">
            <div className="flex items-center gap-3 border-b border-[var(--border-soft)] pb-4">
              <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-[var(--accent)] font-bold text-[var(--on-accent)]">{selected?.full_name.trim().charAt(0) ?? '?'}</div>
              <div className="min-w-0">
                <h2 className="truncate font-bold">{selected?.full_name ?? 'เลือกผู้ปฏิบัติงาน'}</h2>
                <p className="text-xs text-[var(--text-secondary)]">{selected ? `${selected.role_code} · สิทธิ์ตามบทบาทในระบบ` : 'เลือกชื่อจากรายชื่อพนักงาน'}</p>
              </div>
            </div>
            {error && <p role="alert" className="mt-4 rounded-xl border border-red-300 bg-red-50 p-3 text-sm font-semibold text-red-800">{error}</p>}
            <div className="mt-5 rounded-xl border-l-4 border-[var(--cut-accent)] bg-[var(--bg-subtle)] p-4 text-center">
              <p className="text-xs font-semibold text-[var(--text-secondary)]">กรอกรหัส PIN 6 หลัก</p>
              <p className="mt-1 text-[11px] text-[var(--text-secondary)]">บัญชีที่ยังไม่เคยตั้ง PIN ใช้ PIN เริ่มต้น 000000</p>
              <div aria-label={`กรอก PIN แล้ว ${pin.length} หลัก`} className="mt-3 flex justify-center gap-3">
                {Array.from({ length: 6 }, (_, index) => <span key={index} className={`h-4 w-4 rounded-full border-2 ${index < pin.length ? 'border-[var(--accent)] bg-[var(--accent)]' : 'border-[var(--border-soft)] bg-[var(--bg-surface)]'}`} />)}
              </div>
            </div>
            <div className="mx-auto mt-5 grid max-w-md grid-cols-3 gap-3">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => <button key={digit} type="button" disabled={loading} onClick={() => addDigit(digit)} className="dw-card min-h-[4.5rem] select-none text-2xl font-bold active:translate-y-0.5 disabled:opacity-50">{digit}</button>)}
              <button type="button" disabled={loading} onClick={() => { setPin(''); setError(''); }} className="dw-card min-h-[4.5rem] text-xs font-bold uppercase text-red-700 disabled:opacity-50">ล้างค่า</button>
              <button type="button" disabled={loading} onClick={() => addDigit('0')} className="dw-card min-h-[4.5rem] select-none text-2xl font-bold disabled:opacity-50">0</button>
              <button type="button" aria-label="ลบตัวเลข" disabled={loading} onClick={() => setPin((current) => current.slice(0, -1))} className="dw-card flex min-h-[4.5rem] items-center justify-center disabled:opacity-50"><Delete className="h-6 w-6" /></button>
            </div>
            <button type="button" disabled={loading || loadingData || !selectedCode || pin.length !== 6} onClick={() => void unlock()} className="dw-primary mx-auto mt-4 flex min-h-12 w-full max-w-md items-center justify-center gap-2 px-4 font-semibold disabled:cursor-not-allowed disabled:opacity-50">
              <LockKeyhole className="h-5 w-5" />{loading ? 'กำลังตรวจสอบ PIN...' : selectedCode === session?.user.userCode ? 'ปลดล็อกหน้าจอ' : 'ยืนยันและสลับผู้ปฏิบัติงาน'}
            </button>
            <p className="mt-3 text-center text-xs text-[var(--text-secondary)]">กด Enter เพื่อยืนยัน · PIN จะถูกตรวจสอบกับบัญชีผู้ปฏิบัติงาน</p>
          </section>
        </div>
        <footer className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
          <span>DailyWell POS · {session?.user.shopCode} / {branch}</span>
          <span>ทุกการสลับผู้ปฏิบัติงานจะถูกบันทึกใน Audit Log</span>
        </footer>
      </div>
    </main>
  );
}
