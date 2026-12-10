'use client';

import { useState } from 'react';
import { Eye, X } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { setRoleView, storeRoles, useRoleView } from '@/lib/role-view';

const roleLabels: Record<(typeof storeRoles)[number], string> = {
  OWNER: 'เจ้าของร้าน (OWNER)',
  MANAGER: 'ผู้จัดการ (MANAGER)',
  CASHIER: 'แคชเชียร์ (CASHIER)',
  KITCHEN_PREP: 'พนักงานครัว (KITCHEN_PREP)',
};

export function RoleViewControl({ isSuperAdmin, variant = 'default' }: { isSuperAdmin: boolean; variant?: 'default' | 'header' }) {
  const roleView = useRoleView();
  const [targetRole, setTargetRole] = useState<(typeof storeRoles)[number] | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  if (!isSuperAdmin) return null;

  function requestChange(value: string) {
    if (!value && !roleView) return;
    setError('');
    setPin('');
    setTargetRole(storeRoles.find((role) => role === value) ?? null);
    setModalOpen(true);
  }

  async function confirmChange(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!/^\d{6}$/.test(pin)) {
      setError('PIN ต้องเป็นตัวเลข 6 หลัก');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      if (targetRole) {
        const result = await apiRequest<{ accessToken: string }>('/auth/role-view', {
          method: 'POST',
          body: JSON.stringify({ pin, role: targetRole }),
        });
        if (!result.accessToken) throw new Error('ไม่สามารถเริ่มจำลองบทบาทได้');
        setRoleView(targetRole, result.accessToken);
      } else {
        await apiRequest('/auth/role-view/stop', { method: 'POST', body: JSON.stringify({ pin }) });
        setRoleView(null);
      }
      setTargetRole(null);
      setModalOpen(false);
      setPin('');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'ยืนยัน PIN ไม่สำเร็จ');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-xs font-semibold">
          <Eye className="h-4 w-4" />
          <span className="sr-only">จำลองบทบาท</span>
          <select
            aria-label="จำลองบทบาท"
            value={roleView ?? ''}
            onChange={(event) => requestChange(event.target.value)}
            className={`h-10 max-w-48 rounded-xl border px-2 text-xs ${variant === 'header' ? 'border-[var(--dw-shell-topbar-control-border)] bg-[var(--dw-shell-topbar-control-bg)] font-bold text-[var(--dw-shell-topbar-text)]' : 'border-[var(--border-soft)] bg-[var(--bg-surface)]'}`}
          >
            <option value="">มุมมองจริง · SUPER ADMIN</option>
            {storeRoles.map((role) => <option key={role} value={role}>{roleLabels[role]}</option>)}
          </select>
        </label>
        {roleView && (
          <span className="flex items-center gap-1 rounded-lg bg-amber-100 px-2 py-2 text-xs font-semibold text-amber-900">
            บทบาทจำลอง: {roleView}
            <button type="button" aria-label="ปิดการจำลองบทบาท" onClick={() => requestChange('')} className="rounded p-0.5 hover:bg-amber-200">
              <X className="h-3.5 w-3.5" />
            </button>
          </span>
        )}
      </div>
      {modalOpen ? (
        <div className="fixed inset-0 z-[110] grid place-items-center bg-black/50 p-4">
          <form onSubmit={confirmChange} className="dw-card w-full max-w-sm space-y-4 p-5">
            <div>
              <h2 className="text-lg font-semibold">{targetRole ? `จำลองบทบาท ${roleLabels[targetRole]}` : 'ปิดการจำลองบทบาท'}</h2>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">ยืนยันด้วย PIN ของบัญชี SUPER ADMIN</p>
            </div>
            <label className="block text-sm font-semibold">PIN
              <input autoFocus required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} type="password" value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 6))} className="mt-1 h-11 w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3" />
            </label>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" disabled={submitting} onClick={() => { setModalOpen(false); setTargetRole(null); setPin(''); setError(''); }} className="dw-card h-10 px-4 text-sm">ยกเลิก</button>
              <button type="submit" disabled={submitting} className="dw-primary h-10 px-4 text-sm font-semibold">{submitting ? 'กำลังตรวจสอบ...' : 'ยืนยัน PIN'}</button>
            </div>
          </form>
        </div>
      ) : null}
    </>
  );
}
