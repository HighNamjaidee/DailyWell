'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CreditCard, Save } from 'lucide-react';
import { apiRequest, getSession } from '@/lib/api';

type Settings = {
  enabled: boolean;
  verify_url: string;
  api_key_configured: boolean;
};

export default function SystemSlipVerificationPage() {
  const router = useRouter();
  const [settings, setSettings] = useState<Settings>({
    enabled: false,
    verify_url: '',
    api_key_configured: false,
  });
  const [apiKey, setApiKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    const session = getSession();
    if (!session) { router.replace('/login'); return; }
    if (session.user.role !== 'SUPER_ADMIN') { router.replace('/backoffice'); return; }
    apiRequest<Settings>('/system/slip-verification')
      .then(setSettings)
      .catch((error) => setMessage(error instanceof Error ? error.message : 'โหลดตั้งค่าตรวจสลิปไม่สำเร็จ'));
  }, [router]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (settings.enabled && !settings.verify_url.trim()) {
      setMessage('กรุณากรอก Slip Verification URL'); return;
    }
    if (settings.enabled && !apiKey && !settings.api_key_configured) {
      setMessage('กรุณากรอก API Key'); return;
    }
    setSaving(true);
    setMessage('');
    try {
      const updated = await apiRequest<Settings>('/system/slip-verification', {
        method: 'PUT',
        body: JSON.stringify({
          enabled: settings.enabled,
          verify_url: settings.verify_url.trim(),
          ...(apiKey ? { api_key: apiKey } : {}),
        }),
      });
      setSettings(updated);
      setApiKey('');
      setMessage(updated.enabled ? 'เปิดใช้งานตรวจสอบสลิปแล้ว' : 'ปิดใช้งานตรวจสอบสลิปแล้ว');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'บันทึกไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="mx-auto min-h-screen max-w-4xl px-5 py-6 md:px-10 md:py-10">
      <header><p className="text-sm font-semibold text-[var(--text-secondary)]">SUPER ADMIN</p><h1 className="mt-1 text-2xl font-semibold">ตั้งค่าตรวจสอบสลิป</h1></header>
      {message && <p role="status" className="mt-4 rounded-lg bg-[var(--bg-subtle)] p-3 text-sm">{message}</p>}
      <form onSubmit={save} className="dw-card mt-6 p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <CreditCard className="h-5 w-5 text-[var(--accent)]" />
          <div><h2 className="font-semibold">บริการตรวจสอบสลิปภายนอก</h2><p className="mt-1 text-sm text-[var(--text-secondary)]">ใช้ร่วมกันทั้งระบบ กรอกข้อมูลครบจึงเปิดใช้งานได้</p></div>
        </div>
        <label className="mt-5 flex items-center gap-3 text-sm font-semibold">
          <input type="checkbox" checked={settings.enabled} onChange={(event) => setSettings((current) => ({ ...current, enabled: event.target.checked }))} />
          เปิดใช้งานการตรวจสอบสลิป
        </label>
        <div className="mt-5 grid gap-4">
          <label className="text-sm font-semibold">Slip Verification URL
            <input type="url" maxLength={2048} className="mt-1.5 h-11 w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 text-sm" value={settings.verify_url} onChange={(event) => setSettings((current) => ({ ...current, verify_url: event.target.value }))} placeholder="https://api.example.com/verify-slip" />
          </label>
          <label className="text-sm font-semibold">API Key
            <input type="password" maxLength={512} autoComplete="new-password" className="mt-1.5 h-11 w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 text-sm" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder={settings.api_key_configured ? 'บันทึกไว้แล้ว · กรอกใหม่เมื่อต้องการเปลี่ยน' : 'ยังไม่ได้ตั้งค่า'} />
          </label>
        </div>
        <button type="submit" disabled={saving} className="dw-primary mt-5 flex h-11 items-center gap-2 px-5 text-sm font-semibold"><Save className="h-4 w-4" />{saving ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่า'}</button>
      </form>
    </main>
  );
}
