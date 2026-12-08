'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { Link2 } from 'lucide-react';
import { apiRequest, getSession } from '@/lib/api';
import { useRouter } from 'next/navigation';

function subscribeToSession(callback: () => void) {
  window.addEventListener('dailywell-session-change', callback);
  return () => window.removeEventListener('dailywell-session-change', callback);
}

export default function MembersPage() {
  const router = useRouter();
  const [phone, setPhone] = useState('');
  const [member, setMember] = useState<Record<string, unknown> | null>(null);
  const [packages, setPackages] = useState<Record<string, unknown>[]>([]);
  const [message, setMessage] = useState('');
  const [linkToken, setLinkToken] = useState('');
  const [identityConfirmed, setIdentityConfirmed] = useState(false);
  const [linking, setLinking] = useState(false);
  const [linked, setLinked] = useState(false);
  const role = useSyncExternalStore(subscribeToSession, () => getSession()?.user.role, () => undefined);
  const canLink = role === 'OWNER' || role === 'MANAGER' || role === 'SUPER_ADMIN';

  useEffect(() => {
    if (!getSession()) {
      router.replace('/login');
      return;
    }
    if (role === undefined) return;
    if (role === 'CASHIER') {
      router.replace('/backoffice');
      return;
    }
    apiRequest<Record<string, unknown>[]>('/packages').then(setPackages).catch(() => setPackages([]));
  }, [role, router]);

  async function lookup() {
    if (!phone.trim()) return;
    setMember(null);
    setLinkToken('');
    setIdentityConfirmed(false);
    setLinked(false);
    try {
      const found = await apiRequest<Record<string, unknown> | null>(`/members/lookup?phone=${encodeURIComponent(phone.trim())}`);
      setMember(found);
      setMessage(found ? 'พบสมาชิก' : 'ไม่พบสมาชิก');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'ค้นหาไม่สำเร็จ');
    }
  }

  async function approveLink() {
    if (!member || !linkToken.trim() || !identityConfirmed || linking) return;
    setLinking(true);
    try {
      await apiRequest('/liff/link/approve', {
        method: 'POST',
        body: JSON.stringify({ member_code: member.member_code, link_token: linkToken.trim(), identity_confirmed: true }),
      });
      setLinkToken('');
      setIdentityConfirmed(false);
      setLinked(true);
      setMessage('เชื่อมบัญชี LINE สำเร็จ');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'เชื่อมบัญชี LINE ไม่สำเร็จ');
    } finally {
      setLinking(false);
    }
  }

  if (role === undefined || role === 'CASHIER') return null;

  return (
    <main className="min-h-screen px-5 py-6 md:px-10 md:py-10">
      <header><p className="text-sm font-semibold text-[var(--text-secondary)]">FRONT-OF-HOUSE</p><h1 className="mt-1 text-2xl font-semibold">สมาชิกและแพ็กเกจ</h1></header>
      <section className="dw-card mt-8 p-5">
        <label className="block"><span className="mb-2 block text-sm font-semibold">ค้นหาเบอร์โทร</span><div className="flex gap-3"><input className="h-12 min-w-0 flex-1 rounded-[var(--radius-elem)] border px-4" value={phone} disabled={linking} onChange={(event) => { setPhone(event.target.value); setMember(null); setLinkToken(''); setIdentityConfirmed(false); setLinked(false); }} inputMode="tel" /><button className="dw-primary h-12 px-5 font-semibold" disabled={linking} onClick={lookup}>ค้นหา</button></div></label>
        {message && <p className="mt-4 text-sm font-semibold" role="status">{message}</p>}
        {member && <div className="mt-4 border-t pt-4"><strong>{String(member.full_name)}</strong><p className="mt-1 text-sm text-[var(--text-secondary)]">{String(member.member_code)} · แต้มคงเหลือ {String(member.points_balance)} · โทร {String(member.phone)}</p>
          {canLink && (member.line_user_id || linked ? <p className="mt-3 text-sm">เชื่อม LINE แล้ว</p> : <div className="mt-4 space-y-3">
            <label className="block text-sm font-semibold">รหัสเชื่อม LINE<textarea className="mt-1 w-full rounded-[var(--radius-elem)] border bg-[var(--bg-surface)] px-3 py-2 font-normal" rows={3} value={linkToken} disabled={linking} onChange={(event) => setLinkToken(event.target.value)} /></label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={identityConfirmed} disabled={linking} onChange={(event) => setIdentityConfirmed(event.target.checked)} />ยืนยันตัวตนและความยินยอมของลูกค้าแล้ว</label>
            <button type="button" className="dw-primary flex h-11 items-center gap-2 px-4 font-semibold" disabled={linking || !identityConfirmed || !linkToken.trim()} onClick={approveLink}><Link2 className="h-4 w-4" />{linking ? 'กำลังเชื่อม...' : 'อนุมัติเชื่อม LINE'}</button>
          </div>)}
        </div>}
      </section>
      <section className="dw-card mt-6 p-5"><h2 className="font-semibold">แพ็กเกจร้าน</h2><div className="mt-4 grid gap-3 md:grid-cols-2">{packages.map((pkg) => <article className="dw-card p-4" key={String(pkg.package_code)}><strong>{String(pkg.package_name)}</strong><p className="mt-1 text-sm text-[var(--text-secondary)]">เครดิต {String(pkg.total_credits)} · ฿{String(pkg.price_thb)}</p></article>)}</div></section>
    </main>
  );
}
